-- =====================================================================
-- Rumbo · Migración 0004 · La guía en una sola llamada de lectura y una de escritura (HU10)
--
-- Antes, cada acción de la guía hacía de 16 a 29 consultas, de 9 a 17 en serie, y cada
-- viaje a Supabase cuesta unos 300 ms. Esta migración crea dos funciones:
--   guia_contexto(evaluacion, mensajes) → jsonb   todo lo que la guía lee del alumno
--   guia_guardar(evaluacion, lote)      → jsonb   todo lo que escribe una acción, en una
--                                                  transacción (o todo o nada)
-- Lo que casi no cambia (familias, perfiles, tarjetas, hechos, geografía, trayectos y oferta)
-- no pasa por aquí: el servidor lo guarda en memoria unos minutos (src/lib/guia-servidor.ts).
--
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- Requiere 0001, 0002 y 0003.
--
-- Solo crea cosas nuevas (dos funciones): no cambia tablas, vistas ni datos.
-- Va entera en una transacción y sin "or replace": si ya existiera una función con
-- el mismo nombre, falla y no queda nada a medias.
-- Las funciones son security invoker: corren con los permisos de quien llama
-- (service_role, la clave secreta del servidor). Nadie más puede ejecutarlas.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Lectura: guia_contexto
-- ---------------------------------------------------------------------
-- Devuelve (null en cada clave si no existe):
--   evaluacion       estado e ini_r … ini_c
--   participante     grupo y carrera_actual { nombre, familia_id } (solo grupo 'uni')
--   sesion           la fila de guia_sesion (null si aún no se crea)
--   notas            notas activas, por created_at
--   carreras         id, nombre y familia de cada carrera en mente (aunque ya no esté en el catálogo)
--   tarjetas_reaccionadas  las tarjetas con una reacción activa (también las desactivadas)
--   mensajes         los últimos p_mensajes de cada fase, por created_at (0 = ninguno)
create function guia_contexto(p_evaluacion uuid, p_mensajes int default 0)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with
  ev as (
    select e.estado, e.ini_r, e.ini_i, e.ini_a, e.ini_s, e.ini_e, e.ini_c, e.participante_id
    from evaluacion e
    where e.id = p_evaluacion
  ),
  pa as (
    select p.grupo,
           case when p.grupo = 'uni' then (
             select jsonb_build_object('nombre', c.nombre, 'familia_id', c.familia_id)
             from oferta o join carrera c on c.id = o.carrera_id
             where o.id = p.carrera_actual_oferta_id
           ) end as carrera_actual
    from participante p
    join ev on ev.participante_id = p.id
  ),
  se as (
    select s.* from guia_sesion s where s.evaluacion_id = p_evaluacion
  ),
  notas_activas as (
    select n.id, n.tipo, n.departamento, n.carrera_id, n.tarjeta_id, n.presion, n.eje, n.valor,
           n.resumen, n.cita, n.origen, n.activa, n.reemplaza_a, n.created_at
    from nota_alumno n
    where n.evaluacion_id = p_evaluacion and n.activa
  ),
  ultimos as (
    select m.id, m.fase, m.rol, m.texto, m.created_at
    from (
      select m.*, row_number() over (partition by m.fase order by m.created_at desc, m.id desc) as k
      from mensaje_guia m
      where m.evaluacion_id = p_evaluacion and p_mensajes > 0
    ) m
    where m.k <= p_mensajes
  )
  select jsonb_build_object(
    'evaluacion', (select to_jsonb(ev) - 'participante_id' from ev),
    'participante', (select to_jsonb(pa) from pa),
    'sesion', (select to_jsonb(se) from se),
    'notas', coalesce((select jsonb_agg(to_jsonb(na) order by na.created_at, na.id) from notas_activas na), '[]'::jsonb),
    'carreras', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'familia_id', c.familia_id))
      from se
      cross join lateral jsonb_array_elements_text(se.carreras_en_mente) x(id)
      join carrera c on c.id = x.id::uuid
    ), '[]'::jsonb),
    'tarjetas_reaccionadas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'familia_id', t.familia_id, 'carrera_id', t.carrera_id, 'tipo', t.tipo,
               'titulo', t.titulo, 'texto', t.texto, 'eje', t.eje, 'hechos', t.hechos,
               'orden', t.orden, 'activa', t.activa))
      from tarjeta_realidad t
      where t.id in (select na.tarjeta_id from notas_activas na where na.tipo = 'reaccion')
    ), '[]'::jsonb),
    'mensajes', coalesce((select jsonb_agg(to_jsonb(u) order by u.created_at, u.id) from ultimos u), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------
-- 2. Escritura: guia_guardar
-- ---------------------------------------------------------------------
-- p_lote (todas las claves son opcionales):
--   crear_sesion  true → crea guia_sesion si no existe. Si otra pestaña la creó primero,
--                 no guarda nada y devuelve { "sesion_creada": false }.
--   sesion        { columna: valor } solo de: fase_actual, fase_max, residencia_provincia,
--                 lugares_estudio, lugares_no_sabe, carreras_en_mente, no_sabe_carreras,
--                 presiones, foco_actual. Las demás claves se ignoran.
--   terminar      true → pone terminada_at. Si ya estaba terminada: error 'guia_terminada'.
--   desactivar    [id de nota_alumno] que dejan de estar activas
--   mensajes      [{ id, fase, rol, texto, accion, objetivo_turno }] en orden
--   notas         [{ id, tipo, departamento, carrera_id, tarjeta_id, presion, eje, valor,
--                    resumen, cita, origen, reemplaza_a, mensaje_id }] en orden
-- Orden: sesión → mensajes → desactivar → notas (las notas apuntan a sus mensajes y la nota
-- previa se desactiva antes de insertar la nueva, por el índice uq_nota_activa).
-- created_at = now() + n microsegundos, para que el orden de un mismo lote no dependa del azar.
-- Las filas siempre van a p_evaluacion (no se lee evaluacion_id del lote).
-- Devuelve { sesion_creada, mensajes: [{id, created_at}], notas: [{id, created_at}] }.
-- Si algo falla (un check, uq_nota_activa, 'guia_terminada'), no se guarda nada.
create function guia_guardar(p_evaluacion uuid, p_lote jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  s guia_sesion;
  creada boolean := false;
  mensajes jsonb := '[]'::jsonb;
  notas jsonb := '[]'::jsonb;
begin
  if coalesce((p_lote->>'crear_sesion')::boolean, false) then
    insert into guia_sesion (evaluacion_id) values (p_evaluacion)
    on conflict (evaluacion_id) do nothing;
    if not found then
      return jsonb_build_object('sesion_creada', false, 'mensajes', '[]'::jsonb, 'notas', '[]'::jsonb);
    end if;
    creada := true;
  end if;

  -- Bloquea la sesión: dos acciones del mismo alumno a la vez se guardan una después de otra.
  select * into s from guia_sesion where evaluacion_id = p_evaluacion for update;
  if not found then
    raise exception 'No existe la sesión de la guía de %', p_evaluacion using errcode = 'no_data_found';
  end if;

  if jsonb_typeof(p_lote->'sesion') = 'object' then
    s := jsonb_populate_record(s, (p_lote->'sesion') - array['evaluacion_id', 'llamadas_ia', 'iniciada_at', 'terminada_at']);
    update guia_sesion set
      fase_actual          = s.fase_actual,
      fase_max             = s.fase_max,
      residencia_provincia = s.residencia_provincia,
      lugares_estudio      = s.lugares_estudio,
      lugares_no_sabe      = s.lugares_no_sabe,
      carreras_en_mente    = s.carreras_en_mente,
      no_sabe_carreras     = s.no_sabe_carreras,
      presiones            = s.presiones,
      foco_actual          = s.foco_actual
    where evaluacion_id = p_evaluacion;
  end if;

  if coalesce((p_lote->>'terminar')::boolean, false) then
    update guia_sesion set terminada_at = now()
    where evaluacion_id = p_evaluacion and terminada_at is null;
    if not found then
      raise exception 'guia_terminada' using errcode = 'P0001', hint = 'La guía ya estaba terminada.';
    end if;
  end if;

  with nuevos as (
    insert into mensaje_guia (id, evaluacion_id, fase, rol, texto, accion, objetivo_turno, created_at)
    select m.id, p_evaluacion, m.fase, m.rol, m.texto, m.accion, m.objetivo_turno,
           now() + (x.n * interval '1 microsecond')
    from jsonb_array_elements(coalesce(p_lote->'mensajes', '[]'::jsonb)) with ordinality x(m_json, n)
    cross join lateral jsonb_to_record(x.m_json)
      as m(id uuid, fase smallint, rol text, texto text, accion jsonb, objetivo_turno jsonb)
    returning id, created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at) order by created_at), '[]'::jsonb)
  into mensajes from nuevos;

  update nota_alumno set activa = false
  where evaluacion_id = p_evaluacion and activa
    and id in (select x::uuid from jsonb_array_elements_text(coalesce(p_lote->'desactivar', '[]'::jsonb)) x);

  with nuevas as (
    insert into nota_alumno (id, evaluacion_id, tipo, departamento, carrera_id, tarjeta_id, presion, eje, valor,
                             resumen, cita, origen, reemplaza_a, mensaje_id, created_at)
    select n.id, p_evaluacion, n.tipo, n.departamento, n.carrera_id, n.tarjeta_id, n.presion, n.eje, n.valor,
           n.resumen, n.cita, n.origen, n.reemplaza_a, n.mensaje_id,
           now() + (x.k * interval '1 microsecond')
    from jsonb_array_elements(coalesce(p_lote->'notas', '[]'::jsonb)) with ordinality x(n_json, k)
    cross join lateral jsonb_to_record(x.n_json)
      as n(id uuid, tipo text, departamento char(2), carrera_id uuid, tarjeta_id uuid, presion text, eje text,
           valor text, resumen text, cita text, origen text, reemplaza_a uuid, mensaje_id uuid)
    returning id, created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at) order by created_at), '[]'::jsonb)
  into notas from nuevas;

  return jsonb_build_object('sesion_creada', creada, 'mensajes', mensajes, 'notas', notas);
end $$;

-- ---------------------------------------------------------------------
-- 3. Permisos: solo el servidor (service_role). Postgres da EXECUTE a PUBLIC al crear
-- una función y Supabase también a anon y authenticated: se les quita.
-- ---------------------------------------------------------------------
revoke all on function guia_contexto(uuid, int), guia_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function guia_contexto(uuid, int), guia_guardar(uuid, jsonb) to service_role;

commit;
