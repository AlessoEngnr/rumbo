-- =====================================================================
-- Rumbo · Migración 0002 · Catálogo nacional (HU02)
--
-- Reemplaza la tabla "carrera" (que estaba vacía) por tres tablas:
--   institucion → universidades del Perú (SUNEDU · Licenciamiento Institucional)
--   carrera     → cada carrera de pregrado, con su familia y clase CINE
--   oferta      → qué universidad dicta qué carrera, en qué local/departamento
--
-- Fuente: Plataforma Nacional de Datos Abiertos, SUNEDU (corte 28/08/2024).
-- Cómo usarla: Supabase > SQL Editor > New query > pegar todo > Run.
-- Requiere que 0001_inicial.sql ya esté aplicado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Quitar lo que dependía de la tabla carrera antigua
-- ---------------------------------------------------------------------
drop view if exists v_export;
alter table participante drop constraint if exists carrera_solo_uni;
alter table participante drop column if exists carrera_actual_id;
alter table evaluacion   drop column if exists carrera_explorada_id;
drop table if exists carrera;

-- ---------------------------------------------------------------------
-- 2. Institucion
-- ---------------------------------------------------------------------
create table institucion (
  codigo           text primary key,                -- código de entidad SUNEDU ('004')
  nombre           text not null,
  siglas           text,                            -- se completa a mano (UNT, UPAO…)
  tipo             text not null default 'universidad' check (tipo in ('universidad','instituto')),
  gestion          text not null check (gestion in ('publica','privada')),
  estado_licencia  text not null,
  licenciada       boolean not null default false,
  licencia_fin     date,
  departamento     text not null,                   -- del local principal
  provincia        text,
  distrito         text,
  ubigeo           char(6),
  latitud          numeric(11,8),
  longitud         numeric(11,8),
  web              text,
  fecha_corte      date,                            -- fecha del corte de SUNEDU
  activo           boolean not null default true,
  updated_at       timestamptz not null default now()
);
create index idx_institucion_depto on institucion(departamento) where licenciada;
create trigger trg_institucion_updated before update on institucion
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 3. Carrera (entidad núcleo)
-- ---------------------------------------------------------------------
create table carrera (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null,                   -- "Ingeniería de Sistemas"
  nombre_sunedu    text not null unique,            -- "INGENIERÍA DE SISTEMAS" (clave de carga)
  cine_n2_codigo   char(2),                         -- clasificación CINE nivel 2 de SUNEDU
  cine_n2_nombre   text,
  familia_id       text references familia_carrera(id) on update cascade,
  familia_fuente   text not null default 'pendiente'
                     check (familia_fuente in ('regla','cine','manual','pendiente')),
  duracion_anios   smallint not null default 5 check (duracion_anios between 1 and 8),
  enlace_ponte     text,                            -- ficha en Ponte en Carrera
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint familia_si_no_pendiente check (familia_fuente = 'pendiente' or familia_id is not null)
);
create index idx_carrera_familia on carrera(familia_id) where activo;
create trigger trg_carrera_updated before update on carrera
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 4. Oferta (carrera × institución × local)
-- ---------------------------------------------------------------------
create table oferta (
  id                  uuid primary key default gen_random_uuid(),
  institucion_codigo  text not null references institucion(codigo) on update cascade,
  carrera_id          uuid not null references carrera(id) on delete cascade,
  denominacion        text not null,                -- nombre exacto en esa universidad
  codigo_filial       text,
  nombre_filial       text,
  codigo_local        text not null,
  departamento        text not null,
  provincia           text,
  distrito            text,
  latitud             numeric(11,8),
  longitud            numeric(11,8),
  modalidad           text check (modalidad in ('presencial','semipresencial','a distancia')),
  horario             text not null default 'regular' check (horario in ('regular','diferenciado')),
  enlace_oficial      text,
  fecha_corte         date,
  activo              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint oferta_unica unique (institucion_codigo, carrera_id, codigo_local, horario)
);
create index idx_oferta_depto   on oferta(departamento) where activo;
create index idx_oferta_carrera on oferta(carrera_id);
create trigger trg_oferta_updated before update on oferta
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 5. Ajustes en participante y evaluacion
-- ---------------------------------------------------------------------
-- Departamento donde vive el participante: sirve para mostrar primero la oferta cercana
alter table participante add column departamento text not null default 'LA LIBERTAD';
-- Los universitarios eligen su carrera actual como oferta (universidad + carrera + sede)
alter table participante add column carrera_actual_oferta_id uuid references oferta(id);
alter table participante add constraint carrera_solo_uni check (
  (grupo = 'uni' and carrera_actual_oferta_id is not null) or
  (grupo = 'pre' and carrera_actual_oferta_id is null));
alter table evaluacion add column carrera_explorada_id uuid references carrera(id);

-- ---------------------------------------------------------------------
-- 6. Vistas
-- ---------------------------------------------------------------------
-- Catálogo listo para la app: solo universidades licenciadas y registros activos
create view v_catalogo as
select
  o.id as oferta_id, c.id as carrera_id, c.nombre as carrera, c.familia_id, f.nombre as familia,
  c.duracion_anios, c.enlace_ponte, o.denominacion, o.modalidad, o.horario, o.enlace_oficial,
  i.codigo as institucion_codigo, i.nombre as institucion, i.siglas, i.gestion, i.web,
  o.nombre_filial, o.departamento, o.provincia, o.distrito
from oferta o
join carrera c          on c.id = o.carrera_id
join institucion i      on i.codigo = o.institucion_codigo
left join familia_carrera f on f.id = c.familia_id
where o.activo and c.activo and i.activo and i.licenciada;

-- Exportación para el análisis (HU15)
create view v_export as
select
  p.codigo, p.grupo, p.edad, p.grado_ciclo, p.tipo_institucion, p.orientacion_previa, p.departamento,
  ca.nombre as carrera_actual, ca.familia_id as familia_carrera_actual, ia.nombre as universidad_actual,
  e.estado, e.motivo_exclusion,
  e.iniciada_at, e.finalizada_at,
  round(extract(epoch from (e.finalizada_at - e.iniciada_at)) / 60.0, 1) as duracion_min,
  e.ini_r, e.ini_i, e.ini_a, e.ini_s, e.ini_e, e.ini_c,
  e.fin_r, e.fin_i, e.fin_a, e.fin_s, e.fin_e, e.fin_c,
  e.codigo_holland,
  e.top1_familia_id, e.top1_pct, e.top2_familia_id, e.top2_pct, e.top3_familia_id, e.top3_pct,
  (ca.familia_id = e.top1_familia_id)                                          as coincide_top1,
  (ca.familia_id in (e.top1_familia_id, e.top2_familia_id, e.top3_familia_id)) as coincide_top3,
  ce.nombre as carrera_explorada,
  (select count(*) from propuesta_ia x where x.evaluacion_id = e.id)                as propuestas,
  (select count(*) from propuesta_ia x where x.evaluacion_id = e.id and x.aceptada) as propuestas_aceptadas,
  s.i1, s.i2, s.i3, s.i4, s.i5, s.i6, s.i7, s.i8, s.i9, s.i10,
  s.puntaje as sus_total,
  e.utilidad
from participante p
join evaluacion e         on e.participante_id = p.id
left join oferta oa       on oa.id = p.carrera_actual_oferta_id
left join carrera ca      on ca.id = oa.carrera_id
left join institucion ia  on ia.codigo = oa.institucion_codigo
left join carrera ce      on ce.id = e.carrera_explorada_id
left join respuesta_sus s on s.evaluacion_id = e.id;

-- ---------------------------------------------------------------------
-- 7. Seguridad (igual que en 0001: solo el servidor con sb_secret_)
-- ---------------------------------------------------------------------
alter table institucion enable row level security;
alter table carrera     enable row level security;
alter table oferta      enable row level security;
alter view v_catalogo set (security_invoker = true);
alter view v_export   set (security_invoker = true);
revoke all on v_catalogo, v_export from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
