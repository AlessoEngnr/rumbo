// Calcula los trayectos por carretera de cada capital de provincia (196) a cada
// capital de departamento (25) con OSRM corriendo en local (HU10, sección 13 de
// docs/guia-ia.md). No usa APIs externas ni claves. Los pasos para levantar OSRM
// y la regla de ajuste están en data/geo/README.md.
//
// Dos pasos:
//   1. OSRM → data/geo/trayectos-osrm-crudo.csv (metros y segundos tal como salen).
//      Se escribe lote por lote y salta los pares que ya están, así que si se corta
//      basta con volver a correrlo.
//   2. CSV crudo × factor de ajuste → tabla trayecto (km, horas ajustadas, sin_ruta,
//      método 'osrm_local_ajustado', fuente rumbo_trayectos). Es un upsert: se puede repetir.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/calcular-trayectos.mjs --origen=13   → solo provincias de La Libertad
//   node --env-file=.env.local scripts/calcular-trayectos.mjs               → todas (necesita OSRM en localhost:5000)
//   node --env-file=.env.local scripts/calcular-trayectos.mjs --sin-osrm    → solo el paso 2, desde el CSV (sin Docker)
// Opciones: --osrm=http://localhost:5000 (otra dirección)
//
// Transbordadores: el perfil car de OSRM acepta rutas de ferry, y en la selva OSM
// marca así viajes por río de varios días. Por eso se pide la tabla dos veces (con
// y sin ferry). Si difieren, se mira la ruta: un cruce corto de río (≤ 1 h) cuenta
// como carretera; un viaje largo en barco no, y entonces se usa la ruta sin ferry
// o, si no la hay, sin_ruta = true.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// ---------- Ajuste de horas (data/geo/README.md, «Ajuste de horas») ----------
// OSRM supone que se va al límite de velocidad; en la sierra eso no pasa.
// Calibrado con 7 trayectos en bus desde y hacia Trujillo (noviembre de 2026).
const ALTITUD_SIERRA_M = 1000; // si la capital más alta del par está a 1000 m o más…
const FACTOR_SIERRA = 1.5; //     …las horas de OSRM se multiplican por 1,5
const FACTOR_COSTA = 1.05; //     y si no, por 1,05
const METODO = "osrm_local_ajustado";

const UBIGEO = "data/geo/ubigeo.csv";
const CRUDO = "data/geo/trayectos-osrm-crudo.csv";
const CABECERA_CRUDO = "origen_provincia,destino_departamento,metros,segundos,sin_ruta,ferry_largo_s,enganche_origen_m,enganche_destino_m,calculado_el";

const arg = (nombre) => process.argv.find((a) => a.startsWith(`--${nombre}=`))?.split("=")[1];
const OSRM = (arg("osrm") ?? "http://localhost:5000").replace(/\/$/, "");
const ORIGEN = arg("origen");
const SIN_OSRM = process.argv.includes("--sin-osrm");
const LOTE_ORIGENES = 10; // 10 orígenes + 25 destinos = 35 puntos por consulta (OSRM admite 100)
const LOTE_DB = 500;
const FERRY_MAX_S = 3600; // un cruce de río de hasta 1 h se acepta como parte del trayecto
const SNAP_AVISO_M = 2000; // avisar si una capital queda a más de 2 km de la carretera más cercana
// OSRM «engancha» cada punto a la carretera más cercana, aunque esté lejísimos. Si la
// capital queda a más de 10 km (Contamana, Purús…), es que no tiene carretera: sin ruta.
const SIN_CARRETERA_M = 10000;

const falla = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
if (ORIGEN && !/^\d{2}$/.test(ORIGEN)) falla("--origen debe ser un código de departamento de 2 dígitos (La Libertad = 13)");
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  falla("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

async function leerTodo(consulta) {
  const filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await consulta().range(d, d + 999);
    if (error) falla(error.message);
    filas.push(...data);
    if (data.length < 1000) return filas;
  }
}
const leerCsv = (ruta) => {
  const [cab, ...lineas] = readFileSync(ruta, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const cols = cab.split(",");
  return { cab, filas: lineas.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v]))) };
};
const clave = (o, d) => `${o}-${d}`;

// ---------- Datos de partida ----------
const { data: fuente, error: ef } = await db.from("fuente").select("id").eq("clave", "rumbo_trayectos").single();
if (ef) falla(`fuente rumbo_trayectos: ${ef.message}`);
const departamentos = await leerTodo(() => db.from("ubigeo_departamento").select("codigo, nombre, capital, lat, lon").order("codigo"));
let provincias = await leerTodo(() => db.from("ubigeo_provincia").select("codigo, departamento_codigo, nombre, capital, lat, lon").order("codigo"));
if (departamentos.length !== 25 || provincias.length !== 196) {
  falla(`Faltan datos de geografía (${departamentos.length} departamentos, ${provincias.length} provincias). Corre scripts/cargar-geo.mjs.`);
}
const altitud = Object.fromEntries(leerCsv(UBIGEO).filas.map((f) => [f.codigo, Number(f.altitud)]));
const sinAltitud = [...departamentos, ...provincias].filter((x) => !Number.isFinite(altitud[x.codigo]));
if (sinAltitud.length) falla(`${UBIGEO} no tiene altitud de ${sinAltitud.map((x) => x.codigo).join(", ")}`);
if (ORIGEN) provincias = provincias.filter((p) => p.departamento_codigo === ORIGEN);
if (!provincias.length) falla(`No hay provincias del departamento ${ORIGEN}`);
const dep = Object.fromEntries(departamentos.map((d) => [d.codigo, d]));
const prov = Object.fromEntries(provincias.map((p) => [p.codigo, p]));

// ---------- Paso 1: OSRM → CSV crudo ----------
if (!existsSync(CRUDO)) writeFileSync(CRUDO, `${CABECERA_CRUDO}\n`);
const crudoAntes = leerCsv(CRUDO);
if (crudoAntes.cab !== CABECERA_CRUDO) falla(`Cabecera inesperada en ${CRUDO}`);
const yaCrudo = new Set(crudoAntes.filas.map((f) => clave(f.origen_provincia, f.destino_departamento)));
const pendientes = provincias.filter((p) => departamentos.some((d) => !yaCrudo.has(clave(p.codigo, d.codigo))));

console.log(`Orígenes: ${provincias.length} provincias${ORIGEN ? ` de ${dep[ORIGEN].nombre}` : ""}; ${provincias.length - pendientes.length} ya en ${CRUDO}, ${pendientes.length} por calcular.`);
if (pendientes.length && SIN_OSRM) console.log(`  (--sin-osrm: las ${pendientes.length} que faltan se quedan sin calcular)`);

const coords = (puntos) => puntos.map((p) => `${Number(p.lon)},${Number(p.lat)}`).join(";");
async function osrm(ruta) {
  let res;
  try {
    res = await fetch(`${OSRM}${ruta}`);
  } catch {
    falla(`No responde OSRM en ${OSRM}. Levántalo con los pasos de data/geo/README.md (o usa --sin-osrm).`);
  }
  const cuerpo = await res.json().catch(() => ({}));
  // NoRoute / NoSegment son respuestas válidas: no hay camino.
  if (cuerpo.code === "NoRoute" || cuerpo.code === "NoSegment") return null;
  if (!res.ok || cuerpo.code !== "Ok") falla(`OSRM respondió ${res.status} ${cuerpo.code ?? ""} ${cuerpo.message ?? ""}`);
  return cuerpo;
}
async function tabla(origenes, destinos, sinFerry) {
  const sources = origenes.map((_, i) => i).join(";");
  const destinations = destinos.map((_, j) => origenes.length + j).join(";");
  const extra = sinFerry ? "&exclude=ferry" : "";
  return osrm(`/table/v1/driving/${coords([...origenes, ...destinos])}?sources=${sources}&destinations=${destinations}&annotations=duration,distance${extra}`);
}
/** Segundos en ferry de la ruta más rápida entre dos puntos (con ferry permitido). */
async function segundosEnFerry(a, b) {
  const r = await osrm(`/route/v1/driving/${coords([a, b])}?steps=true&overview=false`);
  if (!r) return 0;
  return r.routes[0].legs.flatMap((l) => l.steps).filter((s) => s.mode === "ferry").reduce((t, s) => t + s.duration, 0);
}

let calculadosOsrm = 0;
const avisosSnap = new Map();
if (!SIN_OSRM) {
  for (let i = 0; i < pendientes.length; i += LOTE_ORIGENES) {
    const lote = pendientes.slice(i, i + LOTE_ORIGENES);
    const conFerry = await tabla(lote, departamentos, false);
    const sinFerry = await tabla(lote, departamentos, true);
    if (!conFerry) falla("OSRM no pudo ubicar algún punto del lote (revisa las coordenadas)");
    const aviso = (x, s) => { if (s.distance > SNAP_AVISO_M && s.distance <= SIN_CARRETERA_M) avisosSnap.set(x.codigo, `${x.capital} (${x.codigo}) está a ${(s.distance / 1000).toFixed(1)} km de la carretera más cercana`); };
    conFerry.sources.forEach((s, k) => aviso(lote[k], s));
    conFerry.destinations.forEach((s, k) => aviso(departamentos[k], s));

    const lineas = [];
    const ahora = new Date().toISOString();
    for (const [a, p] of lote.entries()) {
      for (const [b, d] of departamentos.entries()) {
        if (yaCrudo.has(clave(p.codigo, d.codigo))) continue;
        let seg = conFerry.durations[a][b];
        let m = conFerry.distances[a][b];
        const segSin = sinFerry?.durations[a][b] ?? null;
        let ferryLargo = 0;
        // Si la ruta más rápida usa ferry (difiere de la ruta sin ferry), ver cuánto.
        if (seg != null && (segSin == null || Math.abs(segSin - seg) > 1)) {
          const ferry = await segundosEnFerry(p, d);
          if (ferry > FERRY_MAX_S) {
            ferryLargo = Math.round(ferry);
            seg = segSin;
            m = sinFerry?.distances[a][b] ?? null;
          }
        }
        const sinRuta = seg == null;
        const enganche = [Math.round(conFerry.sources[a].distance), Math.round(conFerry.destinations[b].distance)];
        lineas.push([p.codigo, d.codigo, sinRuta ? "" : Math.round(m), sinRuta ? "" : Math.round(seg * 10) / 10, sinRuta, ferryLargo, ...enganche, ahora].join(","));
      }
    }
    appendFileSync(CRUDO, lineas.map((l) => `${l}\n`).join(""));
    calculadosOsrm += lineas.length;
    console.log(`  ✓ OSRM ${lote[0].codigo}…${lote.at(-1).codigo}: ${lineas.length} pares`);
  }
}

// ---------- Paso 2: CSV crudo × ajuste → trayecto ----------
const factorAjuste = (origen, destino) =>
  Math.max(altitud[origen], altitud[destino]) >= ALTITUD_SIERRA_M ? FACTOR_SIERRA : FACTOR_COSTA;

const crudo = leerCsv(CRUDO).filas.filter((f) => prov[f.origen_provincia] && dep[f.destino_departamento]);
const sinCarretera = (f) => Math.max(Number(f.enganche_origen_m), Number(f.enganche_destino_m)) > SIN_CARRETERA_M;
const filas = crudo.map((f) => {
  const sinRuta = f.sin_ruta === "true" || sinCarretera(f);
  return {
    origen_provincia: f.origen_provincia,
    destino_departamento: f.destino_departamento,
    km: sinRuta ? null : Math.round(Number(f.metros) / 100) / 10,
    horas: sinRuta ? null : Math.round((Number(f.segundos) / 3600) * factorAjuste(f.origen_provincia, f.destino_departamento) * 100) / 100,
    sin_ruta: sinRuta,
    metodo: METODO,
    fuente_id: fuente.id,
    calculado_el: f.calculado_el,
  };
});
for (let i = 0; i < filas.length; i += LOTE_DB) {
  const { error } = await db.from("trayecto").upsert(filas.slice(i, i + LOTE_DB), { onConflict: "origen_provincia,destino_departamento" });
  if (error) falla(`Guardando trayecto: ${error.message}`);
}

// ---------- Resumen ----------
const codigos = provincias.map((p) => p.codigo);
const enTabla = (await leerTodo(() =>
  db.from("trayecto").select("origen_provincia, destino_departamento, km, horas, sin_ruta, metodo").in("origen_provincia", codigos),
));
const esperados = codigos.length * departamentos.length;
const sinRuta = enTabla.filter((t) => t.sin_ruta);
const otroMetodo = enTabla.filter((t) => t.metodo !== METODO);
const nombre = (c) => (c.length === 2 ? dep[c].capital : prov[c].capital);
const conFerryLargo = crudo.filter((f) => Number(f.ferry_largo_s) > 0);
const lejosDeCarretera = [...new Set(crudo.filter(sinCarretera).flatMap((f) => [
  ...(Number(f.enganche_origen_m) > SIN_CARRETERA_M ? [`${nombre(f.origen_provincia)} (${(f.enganche_origen_m / 1000).toFixed(0)} km)`] : []),
  ...(Number(f.enganche_destino_m) > SIN_CARRETERA_M ? [`${nombre(f.destino_departamento)} (${(f.enganche_destino_m / 1000).toFixed(0)} km)`] : []),
]))];
const agrupar = (xs, k) => Object.entries(xs.reduce((m, x) => ((m[k(x)] = (m[k(x)] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);

console.log(`\nPares calculados con OSRM en esta corrida: ${calculadosOsrm}`);
console.log(`Pares en trayecto para estos orígenes: ${enTabla.length} de ${esperados} (${enTabla.length - otroMetodo.length} con método ${METODO})`);
console.log(`Pares sin ruta: ${sinRuta.length}`);
for (const [d, n] of agrupar(sinRuta, (t) => t.destino_departamento)) console.log(`  · hacia ${nombre(d)} (${d}): ${n}`);
for (const [o, n] of agrupar(sinRuta.filter((t) => t.destino_departamento !== "16"), (t) => t.origen_provincia)) console.log(`  · desde ${nombre(o)} (${o}): ${n} destinos`);

const largos = enTabla.filter((t) => !t.sin_ruta).sort((x, y) => Number(y.horas) - Number(x.horas)).slice(0, 10);
console.log("\n10 trayectos más largos (horas ajustadas):");
for (const t of largos) {
  console.log(`  ${String(t.horas).padStart(6)} h  ${String(t.km).padStart(7)} km  ${nombre(t.origen_provincia)} (${t.origen_provincia}) → ${nombre(t.destino_departamento)} (${t.destino_departamento})`);
}

const avisos = [];
if (enTabla.length < esperados) avisos.push(`Faltan ${esperados - enTabla.length} pares: vuelve a correr el script con OSRM levantado.`);
if (otroMetodo.length) avisos.push(`${otroMetodo.length} pares tienen otro método (${[...new Set(otroMetodo.map((t) => t.metodo))].join(", ")}).`);
for (const a of avisosSnap.values()) avisos.push(a);
if (lejosDeCarretera.length) avisos.push(`Sin carretera a menos de ${SIN_CARRETERA_M / 1000} km, todos sus pares quedan sin ruta: ${lejosDeCarretera.join(", ")}.`);
if (conFerryLargo.length) {
  const resumen = agrupar(conFerryLargo, (f) => f.destino_departamento).map(([d, n]) => `${nombre(d)} ${n}`).join(", ");
  const quedaronSinRuta = conFerryLargo.filter((f) => f.sin_ruta === "true").length;
  avisos.push(`${conFerryLargo.length} pares tenían como ruta más rápida un viaje largo en barco: ${quedaronSinRuta} quedaron sin ruta y ${conFerryLargo.length - quedaronSinRuta} usan la ruta sin ferry (por destino: ${resumen}).`);
}
console.log(avisos.length ? `\nAvisos:\n${avisos.map((a) => `  · ${a}`).join("\n")}` : "\nSin avisos.");
