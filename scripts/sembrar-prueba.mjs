// Siembra datos SINTÉTICOS para probar el panel del evaluador (HU13).
// La base es compartida: todo lo que se crea queda anotado en data/prueba/ids.json
// y se borra con scripts/borrar-prueba.mjs sin tocar nada más.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/sembrar-prueba.mjs            → siembra ~50 participantes
//   node --env-file=.env.local scripts/sembrar-prueba.mjs --dry-run  → solo muestra qué crearía
//
// Crea participantes pre y uni (los uni con una oferta real de La Libertad), con sus
// 30 respuestas del test, perfil inicial, propuestas de la guía (aceptadas, rechazadas
// y alguna sin responder), SUS y utilidad. 3 evaluaciones quedan excluidas o en curso.
// A una de cada tres completas se le guarda fin_* (con un ajuste de sliders) para que
// el panel use los dos caminos: perfil guardado y perfil calculado.
//
// Nota: cada participante consume un número de seq_codigo_pre / seq_codigo_uni. Al borrar,
// borrar-prueba.mjs indica el SQL para devolver las secuencias a su valor anterior.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// Mismo cálculo del perfil inicial que usa la app (POST /api/test/completar). Node 24 lee el .ts
// directamente; se calla solo su aviso de "module type" para no cambiar package.json.
const avisos = process.listeners("warning");
process.removeAllListeners("warning");
process.on("warning", (w) => { if (w.code !== "MODULE_TYPELESS_PACKAGE_JSON") avisos.forEach((f) => f(w)); });
const { calcularPerfil, DIMENSIONES } = await import("../src/lib/test.ts");

const DRY_RUN = process.argv.includes("--dry-run");
const ARCHIVO = "data/prueba/ids.json";
const DEPARTAMENTO = "LA LIBERTAD";
const N_PRE = 26;
const N_UNI = 24;
const TOPE_GUIA = 20; // tope de la guía anterior a la v3 (±20 por dimensión): solo simula sesiones antiguas con propuesta_ia

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// ---------- Azar reproducible (mulberry32) ----------
let semilla = 20261102;
function azar() {
  semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entero = (min, max) => min + Math.floor(azar() * (max - min + 1));
const elegir = (xs) => xs[Math.floor(azar() * xs.length)];
const gauss = () => Math.sqrt(-2 * Math.log(1 - azar())) * Math.cos(2 * Math.PI * azar());
const limitar = (x, min, max) => Math.min(max, Math.max(min, x));

// ---------- Archivo de ids ----------
function leerIds() {
  if (!existsSync(ARCHIVO)) return null;
  try { return JSON.parse(readFileSync(ARCHIVO, "utf8")); } catch { return null; }
}
const registro = { creado_at: new Date().toISOString(), participantes: [], evaluaciones: [], codigos: [] };
function guardarIds() {
  mkdirSync("data/prueba", { recursive: true });
  writeFileSync(ARCHIVO, JSON.stringify(registro, null, 2) + "\n");
}

const previo = leerIds();
if (previo?.participantes?.length) {
  console.error(`✗ ${ARCHIVO} ya tiene ${previo.participantes.length} participantes de prueba.`);
  console.error("  Bórralos antes con: node --env-file=.env.local scripts/borrar-prueba.mjs");
  process.exit(1);
}

// ---------- Datos de referencia ----------
async function leer(consulta, que) {
  const { data, error } = await consulta;
  if (error) { console.error(`✗ No se pudo leer ${que}: ${error.message}`); process.exit(1); }
  return data ?? [];
}

const items = await leer(db.from("item_test").select("numero, dimension, texto").order("numero"), "item_test");
if (items.length !== 30) { console.error(`✗ item_test tiene ${items.length} ítems; se esperaban 30.`); process.exit(1); }

const familias = await leer(db.from("familia_carrera").select("id, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c"), "familia_carrera");
const dimsFamilia = Object.fromEntries(
  familias.map((f) => [f.id, DIMENSIONES.map((d) => [d, Number(f[`peso_${d.toLowerCase()}`])]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([d]) => d)]),
);

const ofertas = (await leer(
  db.from("v_catalogo").select("oferta_id, carrera, familia_id, siglas, institucion").eq("departamento", DEPARTAMENTO).not("familia_id", "is", null).order("oferta_id").limit(1000),
  "v_catalogo",
));
if (!ofertas.length) { console.error(`✗ No hay ofertas con familia en ${DEPARTAMENTO}.`); process.exit(1); }

// ---------- Generación ----------
const GRADOS_PRE = [["4.º de secundaria", 15, 16], ["5.º de secundaria", 16, 17], ["Egresado", 17, 19]];
const GRADOS_UNI = [["1.º ciclo", 17, 19], ["2.º ciclo", 18, 21], ["3.º ciclo", 18, 24]];
const PREGUNTAS = ["abierta", "eleccion_forzada", "trabajo_ideal", "libre"];
const FUERZA = { leve: 4, moderada: 8, fuerte: 12, eleccion: 6 };
const CITAS = [
  "Me gusta armar cosas con mis manos.",
  "Prefiero resolver problemas de matemática.",
  "Disfruto dibujar y diseñar.",
  "Me gusta ayudar a mis compañeros cuando no entienden.",
  "Quisiera tener mi propio negocio.",
  "Me gusta tener todo ordenado y planificado.",
  "No me veo trabajando en una oficina.",
  "Me aburre hacer siempre lo mismo.",
];
const MOTIVOS = ["SUS incompleto", "Abandonó antes de terminar el test"];

/** Perfil latente: dos dimensiones fuertes (las de su carrera, si es coherente) y el resto bajo. */
function latente(fuertes) {
  const m = Object.fromEntries(DIMENSIONES.map((d) => [d, 2.1 + gauss() * 0.45]));
  m[fuertes[0]] += 1.7;
  m[fuertes[1]] += 1.0;
  return m;
}

function respuestas(lat, cuantas = 30) {
  return items.slice(0, cuantas).map((it) => ({ item_numero: it.numero, valor: limitar(Math.round(lat[it.dimension] + gauss() * 0.8), 1, 5) }));
}

/** Propuestas de la guía. Los deltas no tocan el tope (±20 del test) ni 0–100, así que valor_despues = valor_antes + delta. */
function propuestas(inicial, fuertes) {
  const actual = { ...inicial };
  const lista = [];
  const n = entero(2, 5);
  for (let orden = 1; lista.length < n && orden <= 8; orden++) {
    const dimension = azar() < 0.6 ? elegir(fuertes) : elegir(DIMENSIONES);
    const fuerza = elegir(Object.keys(FUERZA));
    const lo = Math.max(0, inicial[dimension] - TOPE_GUIA) - actual[dimension];
    const hi = Math.min(100, inicial[dimension] + TOPE_GUIA) - actual[dimension];
    let delta = (azar() < 0.7 ? 1 : -1) * FUERZA[fuerza];
    delta = limitar(delta, lo, hi);
    if (delta === 0) continue;
    const r = azar();
    const aceptada = r < 0.62 ? true : r < 0.93 ? false : null;
    const valor_antes = actual[dimension];
    lista.push({
      orden: lista.length + 1,
      pregunta: PREGUNTAS[lista.length % PREGUNTAS.length],
      dimension,
      direccion: delta > 0 ? 1 : -1,
      fuerza,
      delta,
      valor_antes,
      valor_despues: valor_antes + delta,
      cita: elegir(CITAS),
      respuesta_json: { sintetico: true },
      aceptada,
    });
    if (aceptada) actual[dimension] += delta;
  }
  return { lista, actual };
}

function sus(satisfaccion) {
  const fila = {};
  for (let i = 1; i <= 10; i++) {
    const positivo = i % 2 === 1;
    const v = positivo ? 3 + satisfaccion + gauss() * 0.7 : 3 - satisfaccion + gauss() * 0.7;
    fila[`i${i}`] = limitar(Math.round(v), 1, 5);
  }
  return fila;
}

/** Inicio entre hace 14 días y ayer, de 8:00 a 17:59 hora de Lima (UTC−5): la sesión nunca termina en el futuro. */
function inicio() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - entero(1, 14));
  d.setUTCHours(entero(13, 22), entero(0, 59), entero(0, 59), 0);
  return d;
}

const columnas = (prefijo, perfil) => Object.fromEntries(DIMENSIONES.map((d) => [`${prefijo}_${d.toLowerCase()}`, perfil[d]]));

// Plan: N_PRE + N_UNI participantes; los índices de abajo quedan excluidos / en curso.
const plan = [];
for (let i = 0; i < N_PRE; i++) plan.push({ grupo: "pre" });
for (let i = 0; i < N_UNI; i++) plan.push({ grupo: "uni" });
plan[5].especial = "excluida_sus";     // pre: test hecho, SUS incompleto
plan[N_PRE + 3].especial = "excluida_test"; // uni: abandonó el test
plan[N_PRE + 10].especial = "en_curso";      // uni: sesión sin terminar

const resumen = { pre: 0, uni: 0, completas: 0, excluidas: 0, en_curso: 0, propuestas: 0, fin_guardado: 0 };

async function insertar(tabla, filas, que) {
  if (DRY_RUN) return [];
  const { data, error } = await db.from(tabla).insert(filas).select();
  if (error) throw new Error(`${que}: ${error.message}`);
  return data;
}

try {
  let completas = 0;
  for (const p of plan) {
    const [grado, eMin, eMax] = elegir(p.grupo === "pre" ? GRADOS_PRE : GRADOS_UNI);
    const edad = p.grupo === "uni" && azar() < 0.08 ? entero(24, 27) : entero(eMin, eMax);
    const oferta = p.grupo === "uni" ? elegir(ofertas) : null;
    // 60 % de los universitarios tienen intereses coherentes con su carrera.
    const fuertes = oferta && azar() < 0.6
      ? dimsFamilia[oferta.familia_id]
      : (() => { const a = elegir(DIMENSIONES); return [a, elegir(DIMENSIONES.filter((d) => d !== a))]; })();
    const t0 = inicio();
    const minutos = entero(12, 34) + azar();
    const t1 = new Date(t0.getTime() + minutos * 60000);

    const [part] = await insertar("participante", [{
      grupo: p.grupo,
      edad,
      grado_ciclo: grado,
      tipo_institucion: azar() < 0.55 ? "Pública" : "Privada",
      orientacion_previa: azar() < 0.35,
      consentimiento: true,
      consentimiento_at: t0.toISOString(),
      created_at: t0.toISOString(),
      departamento: DEPARTAMENTO,
      carrera_actual_oferta_id: oferta?.oferta_id ?? null,
    }], "participante");
    if (part) { registro.participantes.push(part.id); registro.codigos.push(part.codigo); guardarIds(); }
    resumen[p.grupo]++;

    const lat = latente(fuertes);
    const nResp = p.especial === "excluida_test" ? 11 : p.especial === "en_curso" ? 14 : 30;
    const resp = respuestas(lat, nResp);
    const inicial = nResp === 30 ? calcularPerfil(items, resp) : null;

    let evaluacion = { estado: "completa", motivo_exclusion: null, finalizada_at: t1.toISOString() };
    if (p.especial === "excluida_sus" || p.especial === "excluida_test") {
      evaluacion = { estado: "excluida", motivo_exclusion: MOTIVOS[p.especial === "excluida_sus" ? 0 : 1], finalizada_at: null };
    } else if (p.especial === "en_curso") {
      evaluacion = { estado: "en_curso", motivo_exclusion: null, finalizada_at: null };
    }
    const completa = evaluacion.estado === "completa";

    const props = inicial && evaluacion.estado !== "en_curso" ? propuestas(inicial, fuertes) : { lista: [], actual: inicial };
    // Una de cada tres completas guarda fin_*: perfil tras la guía + un ajuste de sliders.
    let fin = null;
    if (completa && completas++ % 3 === 0) {
      fin = { ...props.actual };
      for (const d of [elegir(DIMENSIONES), elegir(DIMENSIONES)]) {
        fin[d] = limitar(fin[d] + entero(-6, 6), Math.max(0, inicial[d] - TOPE_GUIA), Math.min(100, inicial[d] + TOPE_GUIA));
      }
      resumen.fin_guardado++;
    }

    const [ev] = await insertar("evaluacion", [{
      participante_id: part?.id,
      ...evaluacion,
      iniciada_at: t0.toISOString(),
      ...(inicial ? columnas("ini", inicial) : {}),
      ...(fin ? columnas("fin", fin) : {}),
      utilidad: completa ? limitar(Math.round(3.4 + gauss() * 1.0), 1, 5) : null,
    }], "evaluacion");
    if (ev) { registro.evaluaciones.push(ev.id); guardarIds(); }
    resumen[completa ? "completas" : evaluacion.estado === "excluida" ? "excluidas" : "en_curso"]++;

    await insertar("respuesta_test", resp.map((r, i) => ({
      evaluacion_id: ev?.id, ...r, respondida_at: new Date(t0.getTime() + (i + 1) * 15000).toISOString(),
    })), "respuesta_test");

    if (props.lista.length) {
      resumen.propuestas += props.lista.length;
      await insertar("propuesta_ia", props.lista.map((x, i) => ({
        evaluacion_id: ev?.id,
        ...x,
        created_at: new Date(t0.getTime() + (10 + i * 2) * 60000).toISOString(),
        respondida_at: x.aceptada === null ? null : new Date(t0.getTime() + (11 + i * 2) * 60000).toISOString(),
      })), "propuesta_ia");
    }

    if (completa) {
      await insertar("respuesta_sus", [{ evaluacion_id: ev?.id, ...sus(limitar(gauss() * 0.9 + 0.8, -2, 2)), respondida_at: t1.toISOString() }], "respuesta_sus");
    }
  }
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  console.error(`  Lo creado hasta aquí quedó en ${ARCHIVO}; bórralo con scripts/borrar-prueba.mjs.`);
  process.exit(1);
}

console.log(DRY_RUN ? "Simulación (no se creó nada):" : `✓ Datos de prueba creados. Ids en ${ARCHIVO}.`);
console.log(`  Participantes: ${resumen.pre} pre · ${resumen.uni} uni`);
console.log(`  Evaluaciones: ${resumen.completas} completas · ${resumen.excluidas} excluidas · ${resumen.en_curso} en curso`);
console.log(`  Propuestas: ${resumen.propuestas} · perfiles finales guardados (fin_*): ${resumen.fin_guardado}`);
if (!DRY_RUN) console.log(`  Códigos: ${registro.codigos[0]} … ${registro.codigos.at(-1)}`);
