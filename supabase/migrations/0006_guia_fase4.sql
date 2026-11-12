-- =====================================================================
-- Rumbo · Migración 0006 · Fase 4 · Pon en la balanza (HU11)
--
-- 1. guia_sesion gana tres columnas:
--      prioridades  text[]  lo que más le importa al comparar, en orden (máx. 3) de:
--                           gusto, afinidad, duracion, ingresos, costo, cercania
--      eleccion     uuid    su primera opción (una de sus finalistas)
--      plan_b       uuid    su plan B (otra finalista)
-- 2. nota_alumno acepta el tipo 'eleccion': por qué eligió su primera opción (carrera_id).
--    Se rehacen el check de tipo y el índice uq_nota_activa (una nota activa por objeto).
-- 3. guia_guardar guarda también prioridades, eleccion y plan_b.
--
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- Requiere 0001 a 0005. Va entera en una transacción: si algo falla, no queda nada a medias.
-- Solo añade columnas y un tipo de nota: no borra ni cambia datos.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Columnas de la fase 4
-- ---------------------------------------------------------------------
alter table guia_sesion
  add column prioridades text[] not null default '{}',
  add column eleccion    uuid references carrera(id) on delete set null,
  add column plan_b      uuid references carrera(id) on delete set null;

alter table guia_sesion
  add constraint max_3_prioridades check (cardinality(prioridades) <= 3),
  add constraint prioridades_validas check (prioridades <@ array['gusto','afinidad','duracion','ingresos','costo','cercania']::text[]),
  add constraint plan_b_distinto check (eleccion is null or plan_b is null or eleccion <> plan_b);

-- ---------------------------------------------------------------------
-- 2. Nota 'eleccion'
-- ---------------------------------------------------------------------
alter table nota_alumno drop constraint nota_alumno_tipo_check;
alter table nota_alumno
  add constraint nota_alumno_tipo_check check (tipo in ('lugar','motivo_carrera','presion','reaccion','eje','eleccion')),
  add constraint nota_eleccion check (tipo <> 'eleccion' or (
    carrera_id is not null and departamento is null and tarjeta_id is null and presion is null and eje is null
    and valor is null));

drop index uq_nota_activa;
create unique index uq_nota_activa on nota_alumno (
  evaluacion_id, tipo,
  (case tipo
     when 'lugar'          then departamento::text
     when 'motivo_carrera' then carrera_id::text
     when 'presion'        then presion
     when 'reaccion'       then tarjeta_id::text
     when 'eje'            then eje
     when 'eleccion'       then carrera_id::text
   end)
) where activa;

-- ---------------------------------------------------------------------
-- 3. guia_guardar con las columnas de la fase 4 (el resto, igual que en 0005)
-- ---------------------------------------------------------------------
create or replace function guia_guardar(p_evaluacion uuid, p_lote jsonb)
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
  llamadas int := coalesce((p_lote->>'llamadas_ia')::int, 0);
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
      foco_actual          = s.foco_actual,
      sugeridas            = s.sugeridas,
      finalistas           = s.finalistas,
      prioridades          = s.prioridades,
      eleccion             = s.eleccion,
      plan_b               = s.plan_b
    where evaluacion_id = p_evaluacion;
  end if;

  if llamadas > 0 then
    update guia_sesion set llamadas_ia = llamadas_ia + llamadas where evaluacion_id = p_evaluacion;
  end if;

  if coalesce((p_lote->>'terminar')::boolean, false) then
    update guia_sesion set terminada_at = now()
    where evaluacion_id = p_evaluacion and terminada_at is null;
    if not found then
      raise exception 'guia_terminada' using errcode = 'P0001', hint = 'La guía ya estaba terminada.';
    end if;
  end if;

  with nuevos as (
    insert into mensaje_guia (id, evaluacion_id, fase, rol, texto, accion, objetivo_turno,
                              hechos_usados, respuesta_json, validacion, created_at)
    select m.id, p_evaluacion, m.fase, m.rol, m.texto, m.accion, m.objetivo_turno,
           coalesce(m.hechos_usados, '{}'), m.respuesta_json, m.validacion,
           now() + (x.n * interval '1 microsecond')
    from jsonb_array_elements(coalesce(p_lote->'mensajes', '[]'::jsonb)) with ordinality x(m_json, n)
    cross join lateral jsonb_to_record(x.m_json)
      as m(id uuid, fase smallint, rol text, texto text, accion jsonb, objetivo_turno jsonb,
           hechos_usados text[], respuesta_json jsonb, validacion jsonb)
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

revoke all on function guia_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function guia_guardar(uuid, jsonb) to service_role;

commit;
