-- =====================================================================
-- Rumbo · Migración 0003 · Base de datos de la guía (HU10)
--
-- Crea lo de la sección 7 de docs/guia-ia.md:
--   Geografía     → ubigeo_departamento, ubigeo_provincia, trayecto
--                   y departamento_catalogo (correspondencia con el catálogo)
--   Conocimiento  → fuente, atributo, captura, programa_financiamiento,
--                   hecho, tarjeta_realidad, testimonio
--   Estado        → guia_sesion, mensaje_guia, nota_alumno
--   Vistas        → v_hechos_vigentes, v_vacios, v_oferta_por_departamento
--   Semillas      → fuentes y atributos
--
-- Los 25 departamentos y 196 provincias NO se cargan aquí: los carga
-- scripts/cargar-geo.mjs (sección 13). propuesta_ia queda sin uso y no se toca.
--
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- Requiere 0001_inicial.sql y 0002_catalogo_nacional.sql.
--
-- Va entera en una transacción: si algo falla, no queda nada a medias.
-- No usa "or replace" ni "if not exists": si un nombre ya existiera, falla
-- y se deshace todo en vez de sobrescribirlo.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Geografía
-- ---------------------------------------------------------------------
-- Códigos de ubigeo del INEI (Lima = 15, La Libertad = 13, Otuzco = 1306).
-- Ojo: institucion.ubigeo (SUNEDU) usa otra codificación (Lima = 14): no mezclar.
create table ubigeo_departamento (
  codigo   char(2) primary key check (codigo ~ '^[0-9]{2}$'),
  nombre   text not null unique,                    -- 'La Libertad'
  capital  text not null,                           -- 'Trujillo'
  lat      numeric(9,6) check (lat between -90 and 90),
  lon      numeric(9,6) check (lon between -180 and 180)
);

create table ubigeo_provincia (
  codigo               char(4) primary key check (codigo ~ '^[0-9]{4}$'),
  departamento_codigo  char(2) not null references ubigeo_departamento(codigo),
  nombre               text not null,               -- 'Otuzco'
  capital              text not null,
  lat                  numeric(9,6) check (lat between -90 and 90),
  lon                  numeric(9,6) check (lon between -180 and 180),
  unique (departamento_codigo, nombre),
  constraint provincia_en_su_departamento check (left(codigo, 2) = departamento_codigo)
);
create index idx_provincia_depto on ubigeo_provincia(departamento_codigo);

-- Correspondencia: el catálogo (oferta.departamento, institucion.departamento)
-- guarda el nombre de SUNEDU en mayúsculas ('LA LIBERTAD', 'ÁNCASH', 'CALLAO').
-- Esta tabla lo traduce al código del INEI sin duplicar el catálogo.
create table departamento_catalogo (
  nombre_catalogo      text primary key,           -- tal como está en oferta.departamento
  departamento_codigo  char(2) not null unique check (departamento_codigo ~ '^[0-9]{2}$')
);
insert into departamento_catalogo (nombre_catalogo, departamento_codigo) values
 ('AMAZONAS','01'), ('ÁNCASH','02'), ('APURÍMAC','03'), ('AREQUIPA','04'), ('AYACUCHO','05'),
 ('CAJAMARCA','06'), ('CALLAO','07'), ('CUSCO','08'), ('HUANCAVELICA','09'), ('HUÁNUCO','10'),
 ('ICA','11'), ('JUNÍN','12'), ('LA LIBERTAD','13'), ('LAMBAYEQUE','14'), ('LIMA','15'),
 ('LORETO','16'), ('MADRE DE DIOS','17'), ('MOQUEGUA','18'), ('PASCO','19'), ('PIURA','20'),
 ('PUNO','21'), ('SAN MARTÍN','22'), ('TACNA','23'), ('TUMBES','24'), ('UCAYALI','25');
-- La llave foránea se crea NOT VALID porque ubigeo_departamento aún está vacía:
-- las filas de arriba no se revisan, pero toda fila nueva sí. Después de correr
-- scripts/cargar-geo.mjs se puede validar con:
--   alter table departamento_catalogo validate constraint departamento_catalogo_ubigeo_fk;
alter table departamento_catalogo
  add constraint departamento_catalogo_ubigeo_fk
  foreign key (departamento_codigo) references ubigeo_departamento(codigo) not valid;

-- ---------------------------------------------------------------------
-- 2. Fuentes y atributos
-- ---------------------------------------------------------------------
create table fuente (
  id        uuid primary key default gen_random_uuid(),
  clave     text not null unique,                   -- 'minsa', 'ponte_en_carrera'…
  nombre    text not null,
  dominio   text,                                   -- 'minsa.gob.pe'
  tipo      text not null check (tipo in ('oficial','secundaria','curado_equipo','calculado')),
  url_base  text,
  activa    boolean not null default true
);

create table atributo (
  clave               text primary key,             -- 'duracion_anios'
  nombre              text not null,
  aplica_a            text not null check (aplica_a in ('familia','carrera','institucion','oferta','programa')),
  tipo_valor          text not null check (tipo_valor in ('numero','rango','texto','booleano','enum')),
  unidad              text,
  opciones            jsonb,                        -- solo para enum: ["cortos","largos_ok","mixto"]
  vigencia_dias       int check (vigencia_dias > 0),
  requerido           boolean not null default false,
  fuentes_permitidas  text[] not null default '{}', -- claves de fuente
  prioridad           int not null default 100,
  constraint opciones_solo_enum check (
    (tipo_valor = 'enum' and jsonb_typeof(opciones) = 'array') or
    (tipo_valor <> 'enum' and opciones is null))
);

-- ---------------------------------------------------------------------
-- 3. Trayectos (precalculados por scripts/calcular-trayectos.mjs)
-- ---------------------------------------------------------------------
create table trayecto (
  origen_provincia      char(4) not null references ubigeo_provincia(codigo) on delete cascade,
  destino_departamento  char(2) not null references ubigeo_departamento(codigo) on delete cascade,
  km                    numeric(7,1) check (km >= 0),
  horas                 numeric(5,2) check (horas >= 0),
  sin_ruta              boolean not null default false,
  metodo                text not null default 'osrm_local',
  fuente_id             uuid not null references fuente(id),
  calculado_el          timestamptz not null default now(),
  primary key (origen_provincia, destino_departamento),
  -- Con ruta: horas y km. Sin ruta (Iquitos, por ejemplo): ninguno de los dos.
  constraint trayecto_coherente check (
    (sin_ruta and km is null and horas is null) or
    (not sin_ruta and km is not null and horas is not null))
);
create index idx_trayecto_destino on trayecto(destino_departamento);

-- ---------------------------------------------------------------------
-- 4. Conocimiento verificado
-- ---------------------------------------------------------------------
-- Páginas guardadas por los bots (vacía en el piloto)
create table captura (
  id              uuid primary key default gen_random_uuid(),
  fuente_id       uuid not null references fuente(id),
  url             text not null,
  hash_sha256     char(64) not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  tomado_at       timestamptz not null default now(),
  texto_extraido  text
);
create index idx_captura_fuente on captura(fuente_id);

create table programa_financiamiento (
  id                  uuid primary key default gen_random_uuid(),
  clave               text not null unique,         -- 'beca_18'
  nombre              text not null,
  entidad             text not null,                -- 'PRONABEC'
  tipo                text not null check (tipo in ('beca','credito','beca_institucional')),
  institucion_codigo  text references institucion(codigo) on update cascade,
  url_oficial         text,
  activo              boolean not null default true,
  constraint institucional_con_institucion check (tipo <> 'beca_institucional' or institucion_codigo is not null)
);

create table hecho (
  id                  uuid primary key default gen_random_uuid(),
  ref_externa         text unique,                  -- 'H001' (clave de carga del CSV)
  atributo_clave      text not null references atributo(clave) on update cascade,
  -- Entidad: exactamente una de las cinco
  familia_id          text references familia_carrera(id) on update cascade on delete cascade,
  carrera_id          uuid references carrera(id) on delete cascade,
  institucion_codigo  text references institucion(codigo) on update cascade on delete cascade,
  oferta_id           uuid references oferta(id) on delete cascade,
  programa_id         uuid references programa_financiamiento(id) on delete cascade,
  valor               jsonb not null,
  texto_corto         text not null check (char_length(texto_corto) between 1 and 200),
  cita                text,                         -- frase literal de la fuente
  fuente_id           uuid not null references fuente(id),
  url                 text,
  captura_id          uuid references captura(id) on delete set null,
  fecha_fuente        date,
  estado              text not null default 'pendiente'
                        check (estado in ('pendiente','aprobado','rechazado','vencido')),
  creado_por          text not null check (creado_por in ('humano','bot')),
  verificado_por      text,
  verificado_el       timestamptz,
  vence_el            date,
  reemplaza_a         uuid references hecho(id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint hecho_una_entidad check (
    num_nonnulls(familia_id, carrera_id, institucion_codigo, oferta_id, programa_id) = 1)
);
-- Un solo hecho aprobado por atributo y entidad (el prefijo evita choques entre tipos)
create unique index uq_hecho_aprobado on hecho (
  atributo_clave,
  (coalesce('f:' || familia_id, 'c:' || carrera_id::text, 'i:' || institucion_codigo,
            'o:' || oferta_id::text, 'p:' || programa_id::text))
) where estado = 'aprobado';
create index idx_hecho_carrera on hecho(carrera_id) where carrera_id is not null;
create index idx_hecho_familia on hecho(familia_id) where familia_id is not null;
create index idx_hecho_oferta  on hecho(oferta_id)  where oferta_id  is not null;
create index idx_hecho_estado  on hecho(estado);

-- La entidad del hecho debe ser del tipo que indica atributo.aplica_a
create function validar_entidad_hecho()
returns trigger language plpgsql as $$
declare
  esperado text;
  recibido text;
begin
  select aplica_a into esperado from atributo where clave = new.atributo_clave;
  recibido := case
    when new.familia_id is not null         then 'familia'
    when new.carrera_id is not null         then 'carrera'
    when new.institucion_codigo is not null then 'institucion'
    when new.oferta_id is not null          then 'oferta'
    when new.programa_id is not null        then 'programa'
  end;
  if esperado is distinct from recibido then
    raise exception 'El atributo % aplica a %, pero el hecho es de %', new.atributo_clave, esperado, recibido
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger trg_hecho_entidad before insert or update on hecho
  for each row execute function validar_entidad_hecho();

create table tarjeta_realidad (
  id           uuid primary key default gen_random_uuid(),
  ref_externa  text unique,                         -- 'T001'
  familia_id   text not null references familia_carrera(id) on update cascade,
  carrera_id   uuid references carrera(id) on delete cascade,   -- null = tarjeta de la familia
  tipo         text not null check (tipo in ('duro','engancha')),
  titulo       text not null,
  texto        text not null,
  eje          text check (eje in ('estudios','ingresos','lugar','horario','personas','autonomia')),
  hechos       uuid[] not null default '{}',        -- ids de hecho que respaldan la tarjeta
  orden        int not null default 0,
  activa       boolean not null default true
);
create index idx_tarjeta_carrera on tarjeta_realidad(carrera_id) where activa;
create index idx_tarjeta_familia on tarjeta_realidad(familia_id) where activa;

-- Testimonios de egresados (vacía por ahora)
create table testimonio (
  id           uuid primary key default gen_random_uuid(),
  familia_id   text not null references familia_carrera(id) on update cascade,
  carrera_id   uuid references carrera(id) on delete set null,
  anio_egreso  smallint check (anio_egreso between 1950 and 2100),
  ciudad       text,
  sector       text,
  respuestas   jsonb not null default '{}',
  estado       text not null default 'pendiente' check (estado in ('pendiente','aprobado','rechazado')),
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Estado de la guía
-- ---------------------------------------------------------------------
create table guia_sesion (
  evaluacion_id         uuid primary key references evaluacion(id) on delete cascade,
  fase_actual           smallint not null default 1 check (fase_actual between 1 and 5),
  fase_max              smallint not null default 1 check (fase_max between 1 and 5),
  residencia_provincia  char(4) references ubigeo_provincia(codigo),
  lugares_estudio       char(2)[] not null default '{}',   -- códigos de departamento (INEI)
  lugares_no_sabe       boolean not null default false,
  carreras_en_mente     jsonb not null default '[]',       -- [carrera_id]
  no_sabe_carreras      boolean not null default false,
  presiones             text[] not null default '{}',
  foco_actual           uuid references carrera(id) on delete set null,
  llamadas_ia           int not null default 0 check (llamadas_ia >= 0),
  iniciada_at           timestamptz not null default now(),
  terminada_at          timestamptz,
  constraint fase_max_alcanzada check (fase_actual <= fase_max),
  constraint max_3_lugares check (cardinality(lugares_estudio) <= 3),
  constraint lugares_o_no_sabe check (not (lugares_no_sabe and cardinality(lugares_estudio) > 0)),
  constraint carreras_es_lista check (jsonb_typeof(carreras_en_mente) = 'array'),
  constraint max_4_carreras check (jsonb_array_length(carreras_en_mente) <= 4),
  constraint carreras_o_no_sabe check (not (no_sabe_carreras and jsonb_array_length(carreras_en_mente) > 0)),
  constraint presiones_validas check (presiones <@ array['familia','puntaje','dinero','amigos','nada']::text[])
);

-- Los arreglos no admiten llaves foráneas: el trigger revisa que cada lugar y
-- cada carrera existan y que no se repitan.
create function validar_guia_sesion()
returns trigger language plpgsql as $$
begin
  if (select count(distinct x) from unnest(new.lugares_estudio) x) <> cardinality(new.lugares_estudio) then
    raise exception 'Hay lugares de estudio repetidos' using errcode = 'check_violation';
  end if;
  if exists (select 1 from unnest(new.lugares_estudio) x
             where not exists (select 1 from ubigeo_departamento d where d.codigo = x)) then
    raise exception 'Algún lugar de estudio no es un departamento válido' using errcode = 'foreign_key_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(new.carreras_en_mente) x
             where jsonb_typeof(x) <> 'string'
                or x #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'carreras_en_mente debe ser una lista de ids de carrera' using errcode = 'check_violation';
  end if;
  if (select count(distinct x #>> '{}') from jsonb_array_elements(new.carreras_en_mente) x)
     <> jsonb_array_length(new.carreras_en_mente) then
    raise exception 'Hay carreras en mente repetidas' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements_text(new.carreras_en_mente) x
             where not exists (select 1 from carrera c where c.id = x::uuid)) then
    raise exception 'Alguna carrera en mente no existe' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
create trigger trg_guia_sesion_validar before insert or update on guia_sesion
  for each row execute function validar_guia_sesion();

create table mensaje_guia (
  id              uuid primary key default gen_random_uuid(),
  evaluacion_id   uuid not null references evaluacion(id) on delete cascade,
  fase            smallint not null check (fase between 1 and 5),
  rol             text not null check (rol in ('ia','participante','sistema')),
  texto           text not null,
  objetivo_turno  jsonb,
  accion          jsonb,
  hechos_usados   text[] not null default '{}',     -- ids de hecho o 'tray:{provincia}-{departamento}'
  respuesta_json  jsonb,                            -- salida cruda de Gemini (auditoría)
  validacion      jsonb,                            -- resultado de V1–V8
  created_at      timestamptz not null default now()
);
create index idx_mensaje_guia_eval on mensaje_guia(evaluacion_id, created_at);

create table nota_alumno (
  id             uuid primary key default gen_random_uuid(),
  evaluacion_id  uuid not null references evaluacion(id) on delete cascade,
  tipo           text not null check (tipo in ('lugar','motivo_carrera','presion','reaccion','eje')),
  -- Objeto de la nota (cuál se usa depende del tipo)
  departamento   char(2) references ubigeo_departamento(codigo),
  carrera_id     uuid references carrera(id) on delete cascade,
  tarjeta_id     uuid references tarjeta_realidad(id) on delete cascade,
  presion        text,
  eje            text,
  valor          text,
  resumen        text check (char_length(resumen) <= 160),
  cita           text,
  origen         text not null check (origen in ('ia','participante')),
  activa         boolean not null default true,
  reemplaza_a    uuid references nota_alumno(id) on delete set null,
  mensaje_id     uuid references mensaje_guia(id) on delete set null,
  created_at     timestamptz not null default now(),
  -- Cada tipo usa solo su objeto y sus valores; el resto va en null
  constraint nota_lugar check (tipo <> 'lugar' or (
    departamento is not null and carrera_id is null and tarjeta_id is null and presion is null and eje is null
    and valor in ('me_animo','lo_pensaria','no_me_iria'))),
  constraint nota_motivo_carrera check (tipo <> 'motivo_carrera' or (
    carrera_id is not null and departamento is null and tarjeta_id is null and presion is null and eje is null
    and valor is null)),
  constraint nota_presion check (tipo <> 'presion' or (
    presion in ('familia','puntaje','dinero','amigos')
    and departamento is null and carrera_id is null and tarjeta_id is null and eje is null and valor is null)),
  constraint nota_reaccion check (tipo <> 'reaccion' or (
    tarjeta_id is not null and carrera_id is not null and departamento is null and presion is null and eje is null
    and valor in ('entusiasma','aceptaria','desanimaria'))),
  constraint nota_eje check (tipo <> 'eje' or (
    departamento is null and carrera_id is null and tarjeta_id is null and presion is null and (
      (eje = 'estudios'  and valor in ('cortos','largos_ok','sin_preferencia')) or
      (eje = 'ingresos'  and valor in ('estables','altos_con_riesgo','sin_preferencia')) or
      (eje = 'lugar'     and valor in ('cerca_familia','dispuesto_mudarse','sin_preferencia')) or
      (eje = 'horario'   and valor in ('predecible','variable_ok','sin_preferencia')) or
      (eje = 'personas'  and valor in ('personas_ok','datos_cosas','sin_preferencia')) or
      (eje = 'autonomia' and valor in ('instrucciones_claras','decidir_solo','sin_preferencia')))))
);
-- Una sola nota activa por (evaluación, tipo, objeto)
create unique index uq_nota_activa on nota_alumno (
  evaluacion_id, tipo,
  (case tipo
     when 'lugar'          then departamento::text
     when 'motivo_carrera' then carrera_id::text
     when 'presion'        then presion
     when 'reaccion'       then tarjeta_id::text
     when 'eje'            then eje
   end)
) where activa;
create index idx_nota_eval on nota_alumno(evaluacion_id) where activa;

-- ---------------------------------------------------------------------
-- 6. Vistas
-- ---------------------------------------------------------------------
-- Lo único que lee la guía: hechos aprobados y no vencidos, con su fuente
create view v_hechos_vigentes as
select
  h.id, h.ref_externa, h.atributo_clave, a.nombre as atributo, a.aplica_a as entidad_tipo,
  coalesce(h.familia_id, h.carrera_id::text, h.institucion_codigo, h.oferta_id::text, h.programa_id::text) as entidad_id,
  h.familia_id, h.carrera_id, h.institucion_codigo, h.oferta_id, h.programa_id,
  h.valor, h.texto_corto, h.cita, h.url, h.fecha_fuente, h.vence_el, h.verificado_el,
  f.clave as fuente_clave, f.nombre as fuente_nombre, f.tipo as fuente_tipo
from hecho h
join atributo a on a.clave = h.atributo_clave
join fuente f   on f.id = h.fuente_id
where h.estado = 'aprobado'
  and (h.vence_el is null or h.vence_el >= current_date);

-- Pendientes de investigar: entidad × atributo requerido sin hecho vigente ni pendiente.
-- Carreras y ofertas: solo las que se muestran (v_catalogo).
create view v_vacios as
with entidades as (
  select 'familia'::text as tipo, f.id as entidad_id, f.nombre as entidad_nombre
    from familia_carrera f
  union all
  select distinct 'carrera', v.carrera_id::text, v.carrera
    from v_catalogo v
  union all
  select 'institucion', i.codigo, i.nombre
    from institucion i where i.activo and i.licenciada
  union all
  select 'oferta', v.oferta_id::text, v.carrera || ' · ' || coalesce(v.siglas, v.institucion) || ' · ' || v.departamento
    from v_catalogo v
  union all
  select 'programa', p.id::text, p.nombre
    from programa_financiamiento p where p.activo
),
cubiertos as (
  select h.atributo_clave,
         coalesce(h.familia_id, h.carrera_id::text, h.institucion_codigo, h.oferta_id::text, h.programa_id::text) as entidad_id
  from hecho h
  where h.estado = 'pendiente'
     or (h.estado = 'aprobado' and (h.vence_el is null or h.vence_el >= current_date))
)
select a.clave as atributo_clave, a.nombre as atributo, a.aplica_a as entidad_tipo,
       e.entidad_id, e.entidad_nombre, a.prioridad
from atributo a
join entidades e on e.tipo = a.aplica_a
where a.requerido
  and not exists (select 1 from cubiertos c where c.atributo_clave = a.clave and c.entidad_id = e.entidad_id);

-- Oferta por departamento: cuántas universidades dictan cada carrera en cada departamento.
-- departamento_codigo sale de departamento_catalogo (null si falta la correspondencia).
create view v_oferta_por_departamento as
select
  v.carrera_id, v.carrera, v.familia_id,
  dc.departamento_codigo, v.departamento as departamento_catalogo,
  count(distinct v.institucion_codigo)::int as universidades,
  count(*)::int as ofertas
from v_catalogo v
left join departamento_catalogo dc on dc.nombre_catalogo = v.departamento
group by v.carrera_id, v.carrera, v.familia_id, dc.departamento_codigo, v.departamento;

-- ---------------------------------------------------------------------
-- 7. Semillas: fuentes y atributos
-- ---------------------------------------------------------------------
insert into fuente (clave, nombre, dominio, tipo, url_base) values
 ('minsa',            'Ministerio de Salud (MINSA)',                    'minsa.gob.pe',               'oficial',       'https://www.gob.pe/minsa'),
 ('ponte_en_carrera', 'Ponte en Carrera (MINEDU y MTPE)',               'ponteencarrera.minedu.gob.pe','oficial',      'https://ponteencarrera.minedu.gob.pe'),
 ('pronabec',         'Programa Nacional de Becas y Crédito Educativo (PRONABEC)', 'pronabec.gob.pe',  'oficial',       'https://www.pronabec.gob.pe'),
 ('sunedu',           'Superintendencia Nacional de Educación Superior Universitaria (SUNEDU)', 'sunedu.gob.pe', 'oficial', 'https://www.sunedu.gob.pe'),
 ('web_universidad',  'Web oficial de la universidad',                  null,                         'oficial',       null),
 ('el_peruano',       'Diario Oficial El Peruano',                      'elperuano.pe',               'oficial',       'https://busquedas.elperuano.pe'),
 ('equipo_rumbo',     'Equipo Rumbo (revisión curada)',                 null,                         'curado_equipo', null),
 ('rumbo_trayectos',  'Trayectos estimados por Rumbo (OSRM con datos de © colaboradores de OpenStreetMap)', 'openstreetmap.org', 'calculado', 'https://www.openstreetmap.org/copyright');

insert into atributo (clave, nombre, aplica_a, tipo_valor, unidad, opciones, vigencia_dias, requerido, fuentes_permitidas, prioridad) values
 ('perfil_estudios',      'Perfil: duración de los estudios',     'familia', 'enum',  null, '["cortos","largos_ok","mixto"]',                   null, true,  '{equipo_rumbo}',     10),
 ('perfil_ingresos',      'Perfil: ingresos',                     'familia', 'enum',  null, '["estables","altos_con_riesgo","mixto"]',          null, true,  '{equipo_rumbo}',     11),
 ('perfil_lugar',         'Perfil: lugar de trabajo',             'familia', 'enum',  null, '["cerca_familia","dispuesto_mudarse","mixto"]',    null, true,  '{equipo_rumbo}',     12),
 ('perfil_horario',       'Perfil: horario',                      'familia', 'enum',  null, '["predecible","variable_ok","mixto"]',             null, true,  '{equipo_rumbo}',     13),
 ('perfil_personas',      'Perfil: trato con personas',           'familia', 'enum',  null, '["personas_ok","datos_cosas","mixto"]',            null, true,  '{equipo_rumbo}',     14),
 ('perfil_autonomia',     'Perfil: autonomía',                    'familia', 'enum',  null, '["instrucciones_claras","decidir_solo","mixto"]',  null, true,  '{equipo_rumbo}',     15),
 ('servicio_post_egreso', 'Servicio obligatorio después de egresar', 'carrera', 'texto', null,    null, 730, false, '{minsa}',            40),
 ('ingreso_egresados',    'Ingreso mensual de egresados',         'carrera', 'rango', 'S/ al mes',   null, 365, true,  '{ponte_en_carrera}', 20),
 ('duracion_anios',       'Duración de la carrera',               'oferta',  'numero','años',        null, 730, true,  '{web_universidad}',  30),
 ('pension_ciclo',        'Pensión por ciclo',                    'oferta',  'rango', 'S/ por ciclo',null, 365, false, '{web_universidad}',  50),
 ('modalidades_admision', 'Modalidades de admisión',              'oferta',  'texto', null,          null, 365, false, '{web_universidad}',  60);

-- ---------------------------------------------------------------------
-- 8. Seguridad (igual que en 0001 y 0002: RLS sin políticas, solo el servidor)
-- ---------------------------------------------------------------------
alter table ubigeo_departamento     enable row level security;
alter table ubigeo_provincia        enable row level security;
alter table departamento_catalogo   enable row level security;
alter table trayecto                enable row level security;
alter table fuente                  enable row level security;
alter table atributo                enable row level security;
alter table captura                 enable row level security;
alter table programa_financiamiento enable row level security;
alter table hecho                   enable row level security;
alter table tarjeta_realidad        enable row level security;
alter table testimonio              enable row level security;
alter table guia_sesion             enable row level security;
alter table mensaje_guia            enable row level security;
alter table nota_alumno             enable row level security;
alter view v_hechos_vigentes         set (security_invoker = true);
alter view v_vacios                  set (security_invoker = true);
alter view v_oferta_por_departamento set (security_invoker = true);
revoke all on v_hechos_vigentes, v_vacios, v_oferta_por_departamento from anon, authenticated;
-- Permisos solo sobre lo que crea esta migración (no hay secuencias nuevas: los id son uuid)
grant all on
  ubigeo_departamento, ubigeo_provincia, departamento_catalogo, trayecto,
  fuente, atributo, captura, programa_financiamiento, hecho, tarjeta_realidad, testimonio,
  guia_sesion, mensaje_guia, nota_alumno,
  v_hechos_vigentes, v_vacios, v_oferta_por_departamento
  to service_role;
grant execute on function validar_entidad_hecho(), validar_guia_sesion() to service_role;

commit;
