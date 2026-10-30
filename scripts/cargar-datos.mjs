// ⚠ AVISO: desde la HU03, Supabase es la fuente de verdad del catálogo y se edita
//   en el panel del evaluador (/panel/catalogo). Este script ya no se usa en el día a día:
//   volver a correrlo SOBRESCRIBE lo editado en el panel (fichas de las familias y, vía seed-catalogo.mjs, familia y duración de las carreras).
//   Úsalo solo para una carga inicial o un corte nuevo de SUNEDU, y revisa antes los cambios.
// Carga TODOS los datos de Rumbo a Supabase con un solo comando:
//   1. Catálogo (institucion, carrera, oferta)  → usa scripts/seed-catalogo.mjs
//   2. Fichas de las 8 familias (HU06)           → familia_carrera
//   3. 30 ítems del Mini-IP (HU07)               → item_test
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/cargar-datos.mjs --dry-run   → solo revisa, no carga nada
//   node --env-file=.env.local scripts/cargar-datos.mjs             → carga todo
//
// Si en .env.local está ONET_API_KEY (registro gratuito en O*NET Web Services),
// antes de cargar descarga el texto OFICIAL en español de los 30 ítems y
// reemplaza data/test/item_test.csv. Sin la clave, usa el CSV tal como está.

import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DRY_RUN = process.argv.includes("--dry-run");
const ARCH = {
  familias: "data/catalogo/revisado/familia.csv",
  items: "data/test/item_test.csv",
  seedCatalogo: "scripts/seed-catalogo.mjs",
};
const FAMILIAS = ["ing", "sal", "neg", "der", "edu", "art", "soc", "nat"];
const RIASEC = ["R", "I", "A", "S", "E", "C"];

const titulo = (t) => console.log(`\n=== ${t} ===`);
const falla = (msg) => { console.error(`\n✗ ${msg}\nNo se cargó nada más.`); process.exit(1); };
const urlValida = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };

// ---------- CSV (RFC 4180; acepta , o ;) ----------
function leerCsv(ruta) {
  let texto = readFileSync(ruta, "utf8").replace(/^﻿/, "");
  const primera = texto.split(/\r?\n/, 1)[0];
  const sep = !primera.includes(",") && primera.includes(";") ? ";" : ",";
  const filas = []; let fila = [], campo = "", comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo); filas.push(fila); fila = []; campo = "";
    } else campo += ch;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  const [cab, ...resto] = filas.filter((f) => f.some((c) => c.trim() !== ""));
  return resto.map((f) => Object.fromEntries(cab.map((c, j) => [c.trim(), (f[j] ?? "").trim()])));
}
const celda = (v) => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

// ---------- 1. Catálogo ----------
function correrSeedCatalogo(conDryRun) {
  const args = [ARCH.seedCatalogo, ...(conDryRun ? ["--dry-run"] : [])];
  const r = spawnSync(process.execPath, args, { env: process.env, encoding: "utf8" });
  process.stdout.write(r.stdout || "");
  process.stderr.write(r.stderr || "");
  if (r.status !== 0) falla(`seed-catalogo.mjs terminó con error (código ${r.status}).`);
  return r.stdout || "";
}

titulo("1/3 Catálogo: institucion, carrera, oferta");
const salida = correrSeedCatalogo(true);
const linea = salida.split("\n").find((l) => l.includes("Correcciones del equipo"));
if (!linea) {
  console.warn("⚠ No encontré la línea \"Correcciones del equipo\". ¿Tienes la versión nueva de seed-catalogo.mjs?");
} else {
  const num = (et) => +(linea.match(new RegExp(`${et}\\s+(\\d+)`))?.[1] ?? 0);
  if (num("web") === 0 && num("enlace oficial") === 0) {
    falla("El script no está leyendo data/catalogo/revisado/ (web y enlace oficial en 0). Revisa que los CSV estén ahí con los nombres carrera.csv, institucion.csv y oferta.csv.");
  }
  console.log(`✓ Lee las correcciones del equipo (web ${num("web")}, enlace oficial ${num("enlace oficial")}).`);
}

// ---------- 2. Fichas de familias ----------
titulo("2/3 Fichas de familias (familia_carrera)");
const fichas = leerCsv(ARCH.familias);
const errFichas = [];
const cambiosFichas = fichas.map((f) => {
  const datos = {};
  for (const col of ["que_se_hace", "cursos_tipicos", "donde_se_trabaja"]) {
    if (f[col]) datos[col] = f[col]; else errFichas.push(`${f.familia_id}: ${col} vacío`);
  }
  if (f.enlace_ponte) {
    if (urlValida(f.enlace_ponte)) datos.enlace_ponte = f.enlace_ponte;
    else errFichas.push(`${f.familia_id}: enlace_ponte inválido`);
  }
  if (!FAMILIAS.includes(f.familia_id)) errFichas.push(`familia desconocida: ${f.familia_id}`);
  return { id: f.familia_id, datos };
});
for (const fam of FAMILIAS) if (!cambiosFichas.some((c) => c.id === fam)) errFichas.push(`falta la familia ${fam}`);
if (errFichas.length) falla(`familia.csv:\n  - ${errFichas.join("\n  - ")}`);
console.log(`✓ ${cambiosFichas.length} fichas completas (${cambiosFichas.map((c) => c.id).join(", ")}).`);

// ---------- 3. Ítems del Mini-IP ----------
titulo("3/3 Ítems del Mini-IP (item_test)");
const AREA = { Realistic: "R", Investigative: "I", Artistic: "A", Social: "S", Enterprising: "E", Conventional: "C" };
if (process.env.ONET_API_KEY) {
  try {
    const res = await fetch("https://api-v2.onetcenter.org/mpp/interestprofiler/questions_30?start=1&end=30", {
      headers: { "X-API-Key": process.env.ONET_API_KEY, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const qs = (json.question || []).map((q) => ({ numero: q.index, dimension: AREA[q.area], texto: (q.text || "").trim() }));
    if (qs.length !== 30 || qs.some((q) => !q.dimension || !q.texto)) throw new Error("respuesta incompleta");
    const csv = ["numero,dimension,texto,fuente",
      ...qs.map((q) => [q.numero, q.dimension, q.texto, "O*NET Mi Próximo Paso (oficial)"].map(celda).join(","))].join("\n") + "\n";
    writeFileSync(ARCH.items, csv, "utf8");
    console.log("✓ Texto oficial descargado de O*NET y guardado en data/test/item_test.csv");
  } catch (e) {
    console.warn(`⚠ No se pudo descargar de O*NET (${e.message}). Se usa el CSV existente.`);
  }
}
const items = leerCsv(ARCH.items).map((i) => ({ numero: +i.numero, dimension: i.dimension.toUpperCase(), texto: i.texto, fuente: i.fuente || "" }));
const errItems = [];
if (items.length !== 30) errItems.push(`hay ${items.length} ítems, deben ser 30`);
items.forEach((it, k) => {
  if (it.numero !== k + 1) errItems.push(`fila ${k + 1}: numero ${it.numero} (se esperaba ${k + 1})`);
  if (!RIASEC.includes(it.dimension)) errItems.push(`ítem ${it.numero}: dimensión "${it.dimension}"`);
  if (!it.texto) errItems.push(`ítem ${it.numero}: texto vacío`);
});
for (const d of RIASEC) {
  const n = items.filter((i) => i.dimension === d).length;
  if (n !== 5) errItems.push(`dimensión ${d}: ${n} ítems (deben ser 5)`);
}
if (errItems.length) falla(`item_test.csv:\n  - ${errItems.join("\n  - ")}`);
const provisionales = items.filter((i) => /provisional/i.test(i.fuente)).length;
console.log(`✓ 30 ítems, 5 por dimensión.${provisionales ? ` ⚠ ${provisionales} con traducción provisional (ver ESTADO.md).` : " Texto oficial."}`);

if (DRY_RUN) {
  console.log("\n--dry-run: todo está correcto. No se cargó nada. Ahora corre el mismo comando sin --dry-run.");
  process.exit(0);
}

// ---------- Carga ----------
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) falla("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. ¿Usaste --env-file=.env.local?");

titulo("Cargando catálogo");
correrSeedCatalogo(false);

const { createClient } = await import("@supabase/supabase-js");
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

titulo("Cargando fichas");
for (const { id, datos } of cambiosFichas) {
  const { data, error } = await db.from("familia_carrera").update(datos).eq("id", id).select("id");
  if (error) falla(`familia ${id}: ${error.message}`);
  if (!data?.length) falla(`la familia ${id} no existe en familia_carrera`);
}
console.log(`✓ familia_carrera: ${cambiosFichas.length} fichas`);

titulo("Cargando ítems");
const { error: errUp } = await db.from("item_test").upsert(
  items.map(({ numero, dimension, texto }) => ({ numero, dimension, texto })), { onConflict: "numero" });
if (errUp) falla(`item_test: ${errUp.message}`);
console.log("✓ item_test: 30 ítems");

console.log("\nListo. Todo cargado.");
