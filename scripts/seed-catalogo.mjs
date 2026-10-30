// ⚠ AVISO: desde la HU03, Supabase es la fuente de verdad del catálogo y se edita
//   en el panel del evaluador (/panel/catalogo). Este script ya no se usa en el día a día:
//   volver a correrlo SOBRESCRIBE lo editado en el panel (familia y duración de las carreras).
//   Úsalo solo para una carga inicial o un corte nuevo de SUNEDU, y revisa antes los cambios.
// =====================================================================
// Rumbo · Carga del catálogo nacional desde los datos abiertos de SUNEDU
//
// Uso (desde la raíz del proyecto):
//   node --env-file=.env.local scripts/seed-catalogo.mjs --dry-run   → solo procesa y genera el CSV de revisión
//   node --env-file=.env.local scripts/seed-catalogo.mjs             → procesa y carga a Supabase
//
// Entradas:
//   data/sunedu/licenciamiento.csv   (SUNEDU · Licenciamiento Institucional)
//   data/sunedu/programas.csv        (SUNEDU · Programas de Universidades)
//   data/catalogo/revisado/*.csv     (carrera, institucion, oferta completados por el equipo; opcional)
// Salida:
//   data/catalogo/revisar/carrera.csv, institucion.csv, oferta.csv
//   → se completan en Google Sheets y se guardan con el mismo nombre en data/catalogo/revisado/
//
// Se puede volver a ejecutar cuando SUNEDU publique un corte nuevo: hace upsert.
// =====================================================================
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const DRY_RUN = process.argv.includes('--dry-run');
const RUTA = {
  lic: 'data/sunedu/licenciamiento.csv',
  prog: 'data/sunedu/programas.csv',
  revisar: 'data/catalogo/revisar',
  revisado: 'data/catalogo/revisado',
};
const URL_OK = /^https?:\/\/\S+\.\S+/i;

// ---------- utilidades ----------
const leerSunedu = (ruta) => {
  // Los CSV de SUNEDU vienen en Latin-1, separados por "|" y con saltos CRLF
  const texto = new TextDecoder('latin1').decode(readFileSync(ruta));
  const [cab, ...filas] = texto.split(/\r?\n/).filter((l) => l.trim());
  const cols = cab.split('|');
  return filas.map((l) => Object.fromEntries(l.split('|').map((v, i) => [cols[i], v.trim()])));
};
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const fecha = (s) => (/^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);
const num = (s) => (s && !isNaN(+s) ? +s : null);

const MINUS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'con', 'para', 'a', 'al', 'o', 'u', 'por']);
const ROMANO = /^(ii|iii|iv|vi|vii|viii|ix|xi|xii|xiii|xiv|xv|xvi|xvii|xviii|xix|xx)$/;
const titulo = (s) =>
  s.toLowerCase()
    .replace(/[\p{L}]+/gu, (w, off) =>
      ROMANO.test(w) ? w.toUpperCase() : off > 0 && MINUS.has(w) ? w : w[0].toUpperCase() + w.slice(1))
    .replace(/\b(?:\p{L}\.){2,}\p{L}?\.?/gu, (m) => m.toUpperCase()); // S.A.C., E.I.R.L.

// ---------- normalización del nombre del programa ----------
// Quita prefijos ("CARRERA PROFESIONAL DE") y separa lo que es de la oferta, no de la carrera
// ("(HORARIO DIFERENCIADO)", "(VIRTUAL: SEMIPRESENCIAL)").
function normalizarPrograma(nombreSunedu) {
  let n = nombreSunedu.replace(/\s+/g, ' ').trim();
  let horario = null, modalidad = null;
  n = n.replace(/\s*\(([^)]*)\)\s*$/, (m, dentro) => {
    const d = sinTildes(dentro.toUpperCase());
    if (d.includes('HORARIO DIFERENCIADO')) horario = 'diferenciado';
    else if (d.includes('HORARIO NORMAL')) horario = 'regular';
    else if (d.includes('SEMIPRESENCIAL')) modalidad = 'semipresencial';
    else if (d.includes('VIRTUAL') || d.includes('DISTANCIA')) modalidad = 'a distancia';
    else return m; // otro paréntesis: es parte del nombre
    return '';
  });
  n = n.replace(/^CARRERA PROFESIONAL DE\s+/, '').replace(/^CARRERA DE\s+/, '').trim();
  return { clave: n, nombre: titulo(n), horario, modalidad };
}

// Programas que no son carreras para egresados de secundaria
const ES_COMPLEMENTACION = /COMPLEMENTACION|SEGUNDA TITULACION|^TITULACION|^PROGRAMA DE COMPLEMENTACION/;

// ---------- clasificación en las 8 familias ----------
// 1) reglas por nombre (orden importa)  2) clase CINE nivel 2 de SUNEDU  3) pendiente
const REGLAS = [
  ['edu', /^EDUCACION|CIENCIAS DE LA EDUCACION|PEDAGOG/],
  ['neg', /^INGENIERIA ECONOMICA|INGENIERIA EN AGRONEGOCIOS|INGENIERIA EN ECOTURISMO/],
  ['ing', /INGENIER/],
  ['art', /^ARQUITECT/],
  ['der', /DERECHO|CIENCIAS? POLITIC|RELACIONES INTERNACIONALES/],
  ['sal', /MEDICINA|ENFERMER|OBSTETR|ODONTOL|ESTOMATOL|NUTRICI|FARMAC|BIOQUIMIC|TECNOLOGIA MEDICA|LABORATORIO CLINICO|RADIOLOG|TERAPIA FISICA|TERAPIA OCUPACIONAL|OPTOMETR|SALUD|BROMATOLOG/],
  ['neg', /ECONOM|CONTAB|ADMINISTRA|MARKETING|MERCADOTECNIA|NEGOCIOS|FINANZ|TURISMO|TURISTIC|HOTEL|GASTRONOM|CULINARI|COMERCIO|LOGISTIC|BANCA|SEGUROS|GESTION (EMPRESARIAL|PUBLICA|DE RECURSOS HUMANOS)|SUPPLY CHAIN/],
  ['sal', /ACTIVIDAD FISICA|DEPORTE/],
  ['soc', /PSICOLOG|SOCIOLOG|ANTROPOLOG|TRABAJO SOCIAL|COMUNICACI|PERIODISM|PUBLICIDAD|HISTORI|FILOSOF|ARQUEOLOG|LINGUIST|LITERATURA|TRADUCCI|IDIOMA|TEOLOG|HUMANIDADES|CIENCIAS SOCIALES|ARCHIVIST|BIBLIOTEC|TERAPIA DE LENGUAJE/],
  ['art', /ARTE|DISENO|MUSICA|DANZA|TEATRO|CINE|FOTOGRAF|ANIMACION|MODA/],
  ['nat', /BIOLOG|MATEMAT|ESTADIST|FISICA|QUIMIC|GEOGRAF|AGRONOM|AGRARI|ZOOTECN|ACUICULT|PESQUER|FORESTAL|BIOTECNOLOG|GENETIC/],
  ['ing', /SISTEMAS|SOFTWARE|INFORMATIC|COMPUTACI|DATOS|CIBERSEG|ELECTRON|MECATRON|TELECOMUN|AGROINDUSTR|INDUSTRIAS ALIMENTARIAS/],
];
const POR_CINE = {
  '01': 'neg', '02': 'sal', '04': 'ing', '11': 'edu', '12': 'edu', '13': 'edu', '14': 'edu', '15': 'edu', '16': 'edu', '19': 'edu',
  '21': 'art', '22': 'soc', '23': 'soc', '31': 'soc', '32': 'soc', '41': 'neg', '42': 'der',
  '51': 'nat', '52': 'ing', '53': 'nat', '54': 'nat', '61': 'ing', '71': 'ing', '72': 'ing', '73': 'ing',
  '81': 'nat', '82': 'nat', '83': 'nat', '84': 'sal', '91': 'sal', '92': 'soc',
};
function clasificar(clave, cine) {
  const k = sinTildes(clave);
  for (const [fam, re] of REGLAS) if (re.test(k)) return { familia: fam, fuente: 'regla' };
  if (POR_CINE[cine]) return { familia: POR_CINE[cine], fuente: 'cine' };
  return { familia: null, fuente: 'pendiente' };
}

// Duración: la Ley Universitaria 30220 fija un mínimo de 10 semestres (5 años) para el pregrado
const duracion = (k) => (/^MEDICINA HUMANA/.test(sinTildes(k)) ? 7 : 5);

// ---------- construir catálogo ----------
export function construirCatalogo({ lic, prog, revCarrera = [], revInstitucion = [], revOferta = [] }) {
  const instituciones = new Map();
  for (const r of lic) {
    instituciones.set(r.CODIGO_ENTIDAD, {
      codigo: r.CODIGO_ENTIDAD,
      nombre: titulo(r.NOMBRE),
      gestion: sinTildes(r.TIPO_GESTION).startsWith('PUBLIC') ? 'publica' : 'privada',
      estado_licencia: r.ESTADO_LICENCIAMIENTO,
      licenciada: r.ESTADO_LICENCIAMIENTO === 'LICENCIA OTORGADA',
      licencia_fin: fecha(r.FECHA_FIN_LICENCIAMIENTO),
      departamento: r.DEPARTAMENTO, provincia: r.PROVINCIA, distrito: r.DISTRITO, ubigeo: r.UBIGEO,
      latitud: num(r.LATITUD), longitud: num(r.LONGITUD),
      web: null, fecha_corte: fecha(r.FECHA_CORTE),
    });
  }

  const carreras = new Map(); // clave → carrera
  const ofertas = new Map();  // clave compuesta → oferta
  let excluidas = 0;
  for (const r of prog) {
    if (r.TIPO_NIVEL_ACADEMICO !== 'PREGRADO') continue;
    const p = normalizarPrograma(r.DENOMINACION_PROGRAMA);
    if (ES_COMPLEMENTACION.test(sinTildes(p.clave))) { excluidas++; continue; }

    if (!instituciones.has(r.CODIGO_ENTIDAD)) {
      instituciones.set(r.CODIGO_ENTIDAD, {
        codigo: r.CODIGO_ENTIDAD, nombre: titulo(r.NOMBRE),
        gestion: sinTildes(r.TIPO_GESTION).startsWith('PUBLIC') ? 'publica' : 'privada',
        estado_licencia: r.ESTADO_LICENCIAMIENTO, licenciada: r.ESTADO_LICENCIAMIENTO === 'LICENCIA OTORGADA',
        licencia_fin: fecha(r.FECHA_FIN_LICENCIAMIENTO), departamento: r.DEPARTAMENTO_LOCAL,
        provincia: r.PROVINCIA_LOCAL, distrito: r.DISTRITO_LOCAL, ubigeo: null, latitud: null, longitud: null,
        web: null, fecha_corte: fecha(r.FECHA_CORTE),
      });
    }
    if (!carreras.has(p.clave)) {
      const c = clasificar(p.clave, r.CODIGO_CLASE_PROGRAMA_N2);
      carreras.set(p.clave, {
        nombre: p.nombre, nombre_sunedu: p.clave,
        cine_n2_codigo: r.CODIGO_CLASE_PROGRAMA_N2, cine_n2_nombre: titulo(r.NOMBRE_CLASE_PROGRAMA_N2),
        familia_id: c.familia, familia_fuente: c.fuente, duracion_anios: duracion(p.clave), enlace_ponte: null,
      });
    }
    const k = [r.CODIGO_ENTIDAD, p.clave, r.CODIGO_LOCAL, p.horario || ''].join('|');
    if (!ofertas.has(k)) {
      ofertas.set(k, {
        institucion_codigo: r.CODIGO_ENTIDAD, carrera_clave: p.clave,
        denominacion: titulo(r.DENOMINACION_PROGRAMA.replace(/\s+/g, ' ').trim()),
        codigo_filial: r.CODIGO_FILIAL, nombre_filial: r.NOMBRE_FILIAL, codigo_local: r.CODIGO_LOCAL,
        departamento: r.DEPARTAMENTO_LOCAL, provincia: r.PROVINCIA_LOCAL, distrito: r.DISTRITO_LOCAL,
        latitud: num(r.LATITUD_UBICACION), longitud: num(r.LONGITUD_UBICACION),
        modalidad: p.modalidad, horario: p.horario || 'regular', enlace_oficial: null, fecha_corte: fecha(r.FECHA_CORTE),
      });
    }
  }

  // Correcciones del equipo (archivos de data/catalogo/revisado/); ganan sobre lo automático
  const FAM = new Set(['ing', 'sal', 'neg', 'der', 'edu', 'art', 'soc', 'nat']);
  const t = (v) => (v || '').trim();
  const cambios = { familia: 0, duracion: 0, enlace_ponte: 0, siglas: 0, web: 0, enlace_oficial: 0 };
  for (const m of revCarrera) {
    const c = carreras.get(t(m.nombre_sunedu));
    if (!c) continue;
    const fam = t(m.familia_id).toLowerCase();
    if (FAM.has(fam) && fam !== c.familia_id) { c.familia_id = fam; c.familia_fuente = 'manual'; cambios.familia++; }
    const d = +t(m.duracion_anios);
    if (d >= 1 && d <= 8 && d !== c.duracion_anios) { c.duracion_anios = d; cambios.duracion++; }
    if (URL_OK.test(t(m.enlace_ponte))) { c.enlace_ponte = t(m.enlace_ponte); cambios.enlace_ponte++; }
  }
  for (const w of revInstitucion) {
    const i = instituciones.get(t(w.codigo).padStart(3, '0'));
    if (!i) continue;
    if (t(w.siglas)) { i.siglas = t(w.siglas); cambios.siglas++; }
    if (URL_OK.test(t(w.web))) { i.web = t(w.web); cambios.web++; }
  }
  for (const e of revOferta) {
    const k = [t(e.institucion_codigo).padStart(3, '0'), t(e.carrera_sunedu), t(e.codigo_local), t(e.horario) === 'diferenciado' ? 'diferenciado' : ''].join('|');
    const o = ofertas.get(k);
    if (o && URL_OK.test(t(e.enlace_oficial))) { o.enlace_oficial = t(e.enlace_oficial); cambios.enlace_oficial++; }
  }
  return { cambios, instituciones: [...instituciones.values()], carreras: [...carreras.values()], ofertas: [...ofertas.values()], excluidas };
}

// ---------- CSV (sin dependencias) ----------
const celda = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function leerCsv(ruta) {
  const t = readFileSync(ruta, 'utf8').replace(/^﻿/, '');
  const filas = []; let fila = [], campo = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (ch === '"') q = false; else campo += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else campo += ch;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const [cab, ...resto] = filas.filter((f) => f.some((x) => x.trim()));
  return resto.map((f) => Object.fromEntries(cab.map((c, i) => [c.trim(), f[i] ?? ''])));
}

// ---------- programa principal ----------
async function main() {
  const opc = (r) => (existsSync(r) ? leerCsv(r) : []);
  const cat = construirCatalogo({
    lic: leerSunedu(RUTA.lic), prog: leerSunedu(RUTA.prog),
    revCarrera: opc(`${RUTA.revisado}/carrera.csv`),
    revInstitucion: opc(`${RUTA.revisado}/institucion.csv`),
    revOferta: opc(`${RUTA.revisado}/oferta.csv`),
  });
  mkdirSync(RUTA.revisar, { recursive: true });
  mkdirSync(RUTA.revisado, { recursive: true });
  const guardar = (nombre, cab, filas) =>
    writeFileSync(`${RUTA.revisar}/${nombre}`, '\uFEFF' + [cab.join(',')].concat(filas.map((f) => f.map(celda).join(','))).join('\n'), 'utf8');

  // Archivos para revisar: una tabla por archivo; La Libertad primero
  const instPorCod = new Map(cat.instituciones.map((i) => [i.codigo, i]));
  const carPorClave = new Map(cat.carreras.map((c) => [c.nombre_sunedu, c]));
  const prio = (d) => (d === 'LA LIBERTAD' ? '0' : '1') + d;
  const deptos = new Map();
  for (const o of cat.ofertas) {
    if (!deptos.has(o.carrera_clave)) deptos.set(o.carrera_clave, new Set());
    deptos.get(o.carrera_clave).add(o.departamento);
  }
  const enLL = (c) => (deptos.get(c.nombre_sunedu)?.has('LA LIBERTAD') ? '0' : '1');

  guardar('carrera.csv',
    ['nombre_sunedu', 'nombre', 'clase_cine', 'departamentos', 'familia_id', 'duracion_anios', 'enlace_ponte'],
    [...cat.carreras].sort((a, b) => enLL(a).localeCompare(enLL(b)) || a.nombre.localeCompare(b.nombre, 'es')).map((c) => [
      c.nombre_sunedu, c.nombre, `${c.cine_n2_codigo} ${c.cine_n2_nombre}`, [...deptos.get(c.nombre_sunedu)].sort().join('; '),
      c.familia_id || '', c.duracion_anios, c.enlace_ponte || ''])); 
  guardar('institucion.csv',
    ['codigo', 'nombre', 'gestion', 'departamento', 'siglas', 'web'],
    [...cat.instituciones].filter((i) => i.licenciada)
      .sort((a, b) => prio(a.departamento).localeCompare(prio(b.departamento)) || a.nombre.localeCompare(b.nombre, 'es'))
      .map((i) => [i.codigo, i.nombre, i.gestion, i.departamento, i.siglas || '', i.web || '']));
  guardar('oferta.csv',
    ['institucion_codigo', 'universidad', 'carrera_sunedu', 'carrera', 'denominacion', 'codigo_local', 'filial', 'departamento', 'provincia', 'horario', 'enlace_oficial'],
    [...cat.ofertas].sort((a, b) =>
      prio(a.departamento).localeCompare(prio(b.departamento)) ||
      instPorCod.get(a.institucion_codigo).nombre.localeCompare(instPorCod.get(b.institucion_codigo).nombre, 'es') ||
      a.carrera_clave.localeCompare(b.carrera_clave, 'es')).map((o) => [
      o.institucion_codigo, instPorCod.get(o.institucion_codigo).nombre, o.carrera_clave, carPorClave.get(o.carrera_clave).nombre,
      o.denominacion, o.codigo_local, o.nombre_filial, o.departamento, o.provincia, o.horario, o.enlace_oficial || '']));

  const cuenta = (f) => cat.carreras.filter((c) => c.familia_fuente === f).length;
  console.log(`Instituciones: ${cat.instituciones.length} (${cat.instituciones.filter((i) => i.licenciada).length} licenciadas)`);
  console.log(`Carreras: ${cat.carreras.length} · por regla ${cuenta('regla')} · por CINE ${cuenta('cine')} · manual ${cuenta('manual')} · pendientes ${cuenta('pendiente')}`);
  console.log(`Ofertas: ${cat.ofertas.length} · excluidas (complementación/titulación): ${cat.excluidas}`);
  const x = cat.cambios;
  console.log(`Correcciones del equipo: familia ${x.familia} · duración ${x.duracion} · enlace Ponte ${x.enlace_ponte} · siglas ${x.siglas} · web ${x.web} · enlace oficial ${x.enlace_oficial}`);
  console.log(`Archivos para revisar: ${RUTA.revisar}/ (carrera.csv, institucion.csv, oferta.csv)`);
  if (DRY_RUN) return console.log('Modo --dry-run: no se cargó nada a Supabase.');

  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const lotes = (a, n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  const upsert = async (tabla, filas, onConflict) => {
    for (const lote of lotes(filas)) {
      const { error } = await db.from(tabla).upsert(lote, { onConflict });
      if (error) throw new Error(`${tabla}: ${error.message}`);
    }
    console.log(`✓ ${tabla}: ${filas.length}`);
  };

  await upsert('institucion', cat.instituciones, 'codigo');
  await upsert('carrera', cat.carreras, 'nombre_sunedu');

  const ids = new Map();
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from('carrera').select('id, nombre_sunedu').range(desde, desde + 999);
    if (error) throw error;
    data.forEach((c) => ids.set(c.nombre_sunedu, c.id));
    if (data.length < 1000) break;
  }
  const ofertas = cat.ofertas.map(({ carrera_clave, ...o }) => ({ ...o, carrera_id: ids.get(carrera_clave) }));
  await upsert('oferta', ofertas, 'institucion_codigo,carrera_id,codigo_local,horario');
  console.log('Listo.');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed-catalogo.mjs')) {
  main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
}
