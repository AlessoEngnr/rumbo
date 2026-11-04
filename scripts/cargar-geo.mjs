// Carga los 25 departamentos y las 196 provincias de data/geo/ubigeo.csv en
// ubigeo_departamento y ubigeo_provincia (HU10, sección 13 de docs/guia-ia.md).
// Códigos de 2 dígitos = departamento; de 4 = provincia (ubigeo del INEI).
// La columna altitud no va a la base: solo la usa scripts/calcular-trayectos.mjs.
// Es idempotente: hace upsert por código, así que puede correrse las veces que haga falta.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/cargar-geo.mjs --dry-run   → solo revisa el CSV
//   node --env-file=.env.local scripts/cargar-geo.mjs             → revisa y carga

import { readFileSync } from "node:fs";

const ARCHIVO = "data/geo/ubigeo.csv";
const DRY_RUN = process.argv.includes("--dry-run");
const falla = (msg) => { console.error(`✗ ${msg}\nNo se cargó nada.`); process.exit(1); };

// ---------- Leer y revisar el CSV ----------
const lineas = readFileSync(ARCHIVO, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
const cabecera = lineas.shift();
if (cabecera !== "codigo,nombre,capital,lat,lon,altitud") falla(`Cabecera inesperada en ${ARCHIVO}: ${cabecera}`);

const departamentos = [];
const provincias = [];
for (const [i, linea] of lineas.entries()) {
  const celdas = linea.split(",");
  if (celdas.length !== 6) falla(`Línea ${i + 2}: se esperaban 6 columnas y hay ${celdas.length}`);
  const [codigo, nombre, capital, latTxt, lonTxt, altTxt] = celdas.map((c) => c.trim());
  const lat = Number(latTxt);
  const lon = Number(lonTxt);
  // Caja que contiene al Perú: atrapa coordenadas invertidas o con el signo cambiado.
  if (!(lat > -18.5 && lat < 0 && lon > -81.5 && lon < -68.5)) falla(`Línea ${i + 2} (${codigo}): coordenadas fuera del Perú`);
  if (!/^\d+$/.test(altTxt) || Number(altTxt) > 5000) falla(`Línea ${i + 2} (${codigo}): altitud inválida`);
  if (!nombre || !capital) falla(`Línea ${i + 2} (${codigo}): falta nombre o capital`);
  if (/^\d{2}$/.test(codigo)) departamentos.push({ codigo, nombre, capital, lat, lon });
  else if (/^\d{4}$/.test(codigo)) provincias.push({ codigo, departamento_codigo: codigo.slice(0, 2), nombre, capital, lat, lon });
  else falla(`Línea ${i + 2}: código «${codigo}» no tiene 2 ni 4 dígitos`);
}

if (departamentos.length !== 25) falla(`Se esperaban 25 departamentos y hay ${departamentos.length}`);
if (provincias.length !== 196) falla(`Se esperaban 196 provincias y hay ${provincias.length}`);
const codigosDep = new Set(departamentos.map((d) => d.codigo));
if (codigosDep.size !== 25) falla("Hay códigos de departamento repetidos");
if (new Set(provincias.map((p) => p.codigo)).size !== 196) falla("Hay códigos de provincia repetidos");
const huerfana = provincias.find((p) => !codigosDep.has(p.departamento_codigo));
if (huerfana) falla(`La provincia ${huerfana.codigo} no tiene departamento`);
for (const d of departamentos) {
  // La capital del departamento es la capital de su provincia 01.
  const p01 = provincias.find((p) => p.codigo === `${d.codigo}01`);
  if (!p01 || p01.capital !== d.capital || p01.lat !== d.lat || p01.lon !== d.lon) {
    falla(`El departamento ${d.codigo} no coincide con su provincia ${d.codigo}01`);
  }
}
console.log(`✓ ${ARCHIVO}: ${departamentos.length} departamentos y ${provincias.length} provincias`);
if (DRY_RUN) { console.log("(--dry-run: no se cargó nada)"); process.exit(0); }

// ---------- Cargar ----------
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  falla("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
}
const { createClient } = await import("@supabase/supabase-js");
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// Primero los departamentos: las provincias apuntan a ellos.
for (const [tabla, filas] of [["ubigeo_departamento", departamentos], ["ubigeo_provincia", provincias]]) {
  const { error } = await db.from(tabla).upsert(filas, { onConflict: "codigo" });
  if (error) falla(`${tabla}: ${error.message}`);
  const { count, error: ec } = await db.from(tabla).select("*", { count: "exact", head: true });
  if (ec) falla(`${tabla}: ${ec.message}`);
  console.log(`✓ ${tabla}: ${filas.length} filas cargadas (${count} en la tabla)`);
}

// departamento_catalogo (nombres del catálogo → código INEI) debe apuntar a departamentos que ya existen.
const { data: corr, error: ecorr } = await db.from("departamento_catalogo").select("nombre_catalogo, departamento_codigo");
if (ecorr) falla(`departamento_catalogo: ${ecorr.message}`);
const sinDep = corr.filter((c) => !codigosDep.has(c.departamento_codigo));
if (sinDep.length) falla(`departamento_catalogo apunta a códigos que no existen: ${sinDep.map((c) => c.nombre_catalogo).join(", ")}`);
console.log(`✓ departamento_catalogo: sus ${corr.length} filas apuntan a departamentos cargados`);
console.log("  Ya se puede validar la llave foránea en el SQL Editor de Supabase:");
console.log("  alter table departamento_catalogo validate constraint departamento_catalogo_ubigeo_fk;");
