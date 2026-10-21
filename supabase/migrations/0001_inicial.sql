-- =====================================================================
-- Rumbo · Esquema de base de datos (Supabase / PostgreSQL)
-- HU01 Configuración · Sprint 1
--
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar todo > Run.
-- Es idempotente solo en la primera ejecución: para repetirlo, borra
-- antes el esquema (ver bloque RESET al final, comentado).
--
-- Seguridad: RLS activado en TODAS las tablas y SIN políticas.
-- Resultado: la clave publicable (navegador) no puede leer ni escribir
-- nada. Todo el acceso pasa por las rutas API de Next.js con la clave
-- secreta (sb_secret_...), que usa el rol service_role y salta RLS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Utilidades
-- ---------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 1. FamiliaCarrera (8 familias, pesos RIASEC y ficha)
-- ---------------------------------------------------------------------
create table familia_carrera (
  id               text primary key,               -- 'ing', 'sal', ...
  nombre           text not null unique,
  descripcion      text not null,
  peso_r numeric(3,2) not null default 0 check (peso_r between 0 and 1),
  peso_i numeric(3,2) not null default 0 check (peso_i between 0 and 1),
  peso_a numeric(3,2) not null default 0 check (peso_a between 0 and 1),
  peso_s numeric(3,2) not null default 0 check (peso_s between 0 and 1),
  peso_e numeric(3,2) not null default 0 check (peso_e between 0 and 1),
  peso_c numeric(3,2) not null default 0 check (peso_c between 0 and 1),
  -- Ficha (HU06): se completa después
  que_se_hace      text,
  cursos_tipicos   text,
  donde_se_trabaja text,
  enlace_ponte     text,                            -- Ponte en Carrera
  orden            smallint not null default 0,
  updated_at       timestamptz not null default now(),
  constraint pesos_suman_1 check (peso_r + peso_i + peso_a + peso_s + peso_e + peso_c = 1.00)
);
create trigger trg_familia_updated before update on familia_carrera
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 2. Carrera (entidad núcleo · HU02 / HU03)
-- ---------------------------------------------------------------------
create table carrera (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null,
  familia_id       text not null references familia_carrera(id) on update cascade,
  duracion_anios   smallint not null check (duracion_anios between 1 and 8),
  instituciones    text[] not null default '{}',   -- universidades de Trujillo
  enlace_oficial   text,                            -- ficha en Ponte en Carrera o web de la universidad
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint carrera_nombre_unico unique (nombre)
);
create index idx_carrera_familia on carrera(familia_id) where activo;
create trigger trg_carrera_updated before update on carrera
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 3. Ítems del Mini-IP (30 ítems, 5 por dimensión)
--    Cargar el texto oficial en español de O*NET (Rounds et al., 2016).
-- ---------------------------------------------------------------------
create table item_test (
  numero     smallint primary key check (numero between 1 and 30),
  dimension  char(1) not null check (dimension in ('R','I','A','S','E','C')),
  texto      text not null
);

-- ---------------------------------------------------------------------
-- 4. Participante (anónimo, código automático P-001 / U-001)
-- ---------------------------------------------------------------------
create sequence seq_codigo_pre;
create sequence seq_codigo_uni;

create table participante (
  id                  uuid primary key default gen_random_uuid(),
  codigo              text not null unique,         -- lo pone el trigger
  grupo               text not null check (grupo in ('pre','uni')),
  edad                smallint not null check (edad between 14 and 40),
  grado_ciclo         text not null check (grado_ciclo in (
                        '4.º de secundaria','5.º de secundaria','Egresado',
                        '1.º ciclo','2.º ciclo','3.º ciclo')),
  tipo_institucion    text not null check (tipo_institucion in ('Pública','Privada')),
  orientacion_previa  boolean not null,
  carrera_actual_id   uuid references carrera(id),
  consentimiento      boolean not null check (consentimiento),   -- solo se registra si aceptó
  consentimiento_at   timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  -- coherencia grupo ↔ grado y carrera
  constraint grado_segun_grupo check (
    (grupo = 'pre' and grado_ciclo in ('4.º de secundaria','5.º de secundaria','Egresado')) or
    (grupo = 'uni' and grado_ciclo in ('1.º ciclo','2.º ciclo','3.º ciclo'))),
  constraint carrera_solo_uni check (
    (grupo = 'uni' and carrera_actual_id is not null) or
    (grupo = 'pre' and carrera_actual_id is null))
);

create or replace function asignar_codigo_participante()
returns trigger language plpgsql as $$
begin
  if new.grupo = 'pre' then
    new.codigo := 'P-' || lpad(nextval('seq_codigo_pre')::text, 3, '0');
  else
    new.codigo := 'U-' || lpad(nextval('seq_codigo_uni')::text, 3, '0');
  end if;
  return new;
end $$;
create trigger trg_participante_codigo before insert on participante
  for each row execute function asignar_codigo_participante();

-- ---------------------------------------------------------------------
-- 5. Evaluacion (una por participante: perfil inicial, final, top 3)
-- ---------------------------------------------------------------------
create table evaluacion (
  id                   uuid primary key default gen_random_uuid(),
  participante_id      uuid not null unique references participante(id) on delete cascade,
  estado               text not null default 'en_curso'
                         check (estado in ('en_curso','completa','excluida')),
  motivo_exclusion     text,
  iniciada_at          timestamptz not null default now(),
  finalizada_at        timestamptz,
  -- Perfil inicial: P = (S − 5) / 20 × 100, calculado del Mini-IP
  ini_r smallint check (ini_r between 0 and 100),
  ini_i smallint check (ini_i between 0 and 100),
  ini_a smallint check (ini_a between 0 and 100),
  ini_s smallint check (ini_s between 0 and 100),
  ini_e smallint check (ini_e between 0 and 100),
  ini_c smallint check (ini_c between 0 and 100),
  -- Perfil final (tras sliders y propuestas de la IA)
  fin_r smallint check (fin_r between 0 and 100),
  fin_i smallint check (fin_i between 0 and 100),
  fin_a smallint check (fin_a between 0 and 100),
  fin_s smallint check (fin_s between 0 and 100),
  fin_e smallint check (fin_e between 0 and 100),
  fin_c smallint check (fin_c between 0 and 100),
  codigo_holland       char(3),                     -- p. ej. 'RIC'
  top1_familia_id      text references familia_carrera(id),
  top1_pct             smallint,
  top2_familia_id      text references familia_carrera(id),
  top2_pct             smallint,
  top3_familia_id      text references familia_carrera(id),
  top3_pct             smallint,
  carrera_explorada_id uuid references carrera(id),
  utilidad             smallint check (utilidad between 1 and 5),
  constraint excluida_con_motivo check (estado <> 'excluida' or motivo_exclusion is not null),
  constraint completa_con_cierre check (estado <> 'completa' or finalizada_at is not null)
);
create index idx_evaluacion_estado on evaluacion(estado);

-- ---------------------------------------------------------------------
-- 6. RespuestaTest (30 por evaluación)
-- ---------------------------------------------------------------------
create table respuesta_test (
  evaluacion_id  uuid not null references evaluacion(id) on delete cascade,
  item_numero    smallint not null references item_test(numero),
  valor          smallint not null check (valor between 1 and 5),
  respondida_at  timestamptz not null default now(),
  primary key (evaluacion_id, item_numero)
);

-- ---------------------------------------------------------------------
-- 7. PropuestaIA (cada ajuste propuesto por la guía y la decisión)
-- ---------------------------------------------------------------------
create table propuesta_ia (
  id              uuid primary key default gen_random_uuid(),
  evaluacion_id   uuid not null references evaluacion(id) on delete cascade,
  orden           smallint not null,                -- 1, 2, 3… dentro de la evaluación
  pregunta        text not null check (pregunta in ('abierta','eleccion_forzada','trabajo_ideal','libre')),
  dimension       char(1) not null check (dimension in ('R','I','A','S','E','C')),
  direccion       smallint not null check (direccion in (-1, 1)),
  fuerza          text not null check (fuerza in ('leve','moderada','fuerte','eleccion')),
  delta           smallint not null check (delta between -20 and 20),  -- ya con tope ±20
  valor_antes     smallint not null check (valor_antes between 0 and 100),
  valor_despues   smallint not null check (valor_despues between 0 and 100),
  cita            text,                             -- evidencia textual del participante
  respuesta_json  jsonb,                            -- salida cruda de Gemini (auditoría)
  aceptada        boolean,                          -- null = sin responder
  respondida_at   timestamptz,
  created_at      timestamptz not null default now(),
  unique (evaluacion_id, orden)
);
create index idx_propuesta_eval on propuesta_ia(evaluacion_id);

-- ---------------------------------------------------------------------
-- 8. RespuestaSUS (10 ítems + puntaje calculado por la BD)
-- ---------------------------------------------------------------------
create table respuesta_sus (
  evaluacion_id  uuid primary key references evaluacion(id) on delete cascade,
  i1  smallint not null check (i1  between 1 and 5),
  i2  smallint not null check (i2  between 1 and 5),
  i3  smallint not null check (i3  between 1 and 5),
  i4  smallint not null check (i4  between 1 and 5),
  i5  smallint not null check (i5  between 1 and 5),
  i6  smallint not null check (i6  between 1 and 5),
  i7  smallint not null check (i7  between 1 and 5),
  i8  smallint not null check (i8  between 1 and 5),
  i9  smallint not null check (i9  between 1 and 5),
  i10 smallint not null check (i10 between 1 and 5),
  -- Brooke: impares (x−1), pares (5−x), total × 2.5
  puntaje numeric(5,2) generated always as (
    2.5 * ((i1-1) + (5-i2) + (i3-1) + (5-i4) + (i5-1) + (5-i6) + (i7-1) + (5-i8) + (i9-1) + (5-i10))
  ) stored,
  respondida_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 9. Vista para el panel y la exportación CSV (HU13–HU15)
-- ---------------------------------------------------------------------
create view v_export as
select
  p.codigo, p.grupo, p.edad, p.grado_ciclo, p.tipo_institucion,
  p.orientacion_previa, ca.nombre as carrera_actual, ca.familia_id as familia_carrera_actual,
  e.estado, e.motivo_exclusion,
  e.iniciada_at, e.finalizada_at,
  round(extract(epoch from (e.finalizada_at - e.iniciada_at)) / 60.0, 1) as duracion_min,
  e.ini_r, e.ini_i, e.ini_a, e.ini_s, e.ini_e, e.ini_c,
  e.fin_r, e.fin_i, e.fin_a, e.fin_s, e.fin_e, e.fin_c,
  e.codigo_holland,
  e.top1_familia_id, e.top1_pct, e.top2_familia_id, e.top2_pct, e.top3_familia_id, e.top3_pct,
  (ca.familia_id = e.top1_familia_id)                                        as coincide_top1,
  (ca.familia_id in (e.top1_familia_id, e.top2_familia_id, e.top3_familia_id)) as coincide_top3,
  ce.nombre as carrera_explorada,
  (select count(*) from propuesta_ia x where x.evaluacion_id = e.id)                  as propuestas,
  (select count(*) from propuesta_ia x where x.evaluacion_id = e.id and x.aceptada)   as propuestas_aceptadas,
  s.i1, s.i2, s.i3, s.i4, s.i5, s.i6, s.i7, s.i8, s.i9, s.i10,
  s.puntaje as sus_total,
  e.utilidad
from participante p
join evaluacion e       on e.participante_id = p.id
left join carrera ca    on ca.id = p.carrera_actual_id
left join carrera ce    on ce.id = e.carrera_explorada_id
left join respuesta_sus s on s.evaluacion_id = e.id;

-- ---------------------------------------------------------------------
-- 10. Seguridad: RLS sin políticas (solo el servidor con sb_secret_)
-- ---------------------------------------------------------------------
alter table familia_carrera enable row level security;
alter table carrera         enable row level security;
alter table item_test       enable row level security;
alter table participante    enable row level security;
alter table evaluacion      enable row level security;
alter table respuesta_test  enable row level security;
alter table propuesta_ia    enable row level security;
alter table respuesta_sus   enable row level security;
-- La vista respeta los permisos de quien consulta (no la expone a anon)
alter view v_export set (security_invoker = true);
revoke all on v_export from anon, authenticated;
-- Permisos explícitos para el servidor (clave sb_secret_ → rol service_role).
-- Necesario si al crear el proyecto se desmarcó "Automatically expose new tables".
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------
-- 11. Datos iniciales: familias y pesos
-- ---------------------------------------------------------------------
insert into familia_carrera (id, nombre, descripcion, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c, orden) values
 ('ing','Ingeniería y tecnología','Diseñar, construir y mejorar sistemas, máquinas, obras y tecnología.', .45,.40,0,0,0,.15, 1),
 ('sal','Ciencias de la salud','Prevenir, diagnosticar y tratar problemas de salud de las personas.', .20,.40,0,.40,0,0, 2),
 ('neg','Negocios y economía','Gestionar empresas, recursos, finanzas y mercados.', 0,0,0,.10,.50,.40, 3),
 ('der','Derecho y ciencias políticas','Interpretar normas, defender derechos y analizar el poder público.', 0,.20,0,.35,.45,0, 4),
 ('edu','Educación','Enseñar y acompañar el aprendizaje en distintas edades.', 0,0,.20,.60,0,.20, 5),
 ('art','Arte, arquitectura y diseño','Crear espacios, imágenes y piezas con intención estética y funcional.', .25,.15,.60,0,0,0, 6),
 ('soc','Ciencias sociales y humanidades','Entender a las personas, la comunicación y la sociedad.', 0,.25,.30,.45,0,0, 7),
 ('nat','Ciencias naturales y exactas','Estudiar la naturaleza y los números con método científico.', .25,.60,0,0,0,.15, 8);

-- =====================================================================
-- RESET (solo en desarrollo): descomentar para borrar y volver a correr
-- =====================================================================
-- drop view if exists v_export;
-- drop table if exists respuesta_sus, propuesta_ia, respuesta_test, evaluacion,
--   participante, item_test, carrera, familia_carrera cascade;
-- drop sequence if exists seq_codigo_pre, seq_codigo_uni;
-- drop function if exists asignar_codigo_participante, set_updated_at;
