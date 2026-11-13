-- =====================================================================
-- Rumbo · Migración 0007 · Fase 5 · Tu plan (HU11)
--
-- guia_sesion gana tres columnas:
--   universidad    uuid  la oferta (carrera en una universidad) a la que postularía su primera opción
--   universidad_b  uuid  la de su plan B (opcional)
--   primer_paso    text  lo que hará primero (máx. 160 caracteres)
-- y guia_guardar las guarda.
--
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- Requiere 0001 a 0006. Va entera en una transacción: si algo falla, no queda nada a medias.
-- Solo añade columnas: no borra ni cambia datos.
-- =====================================================================

begin;

alter table guia_sesion
  add column universidad   uuid references oferta(id) on delete set null,
  add column universidad_b uuid references oferta(id) on delete set null,
  add column primer_paso   text check (char_length(primer_paso) <= 160);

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
      plan_b               = s.plan_b,
      universidad          = s.universidad,
      universidad_b        = s.universidad_b,
      primer_paso          = s.primer_paso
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
