// Borra SOLO los datos sintéticos creados por scripts/sembrar-prueba.mjs (HU13).
// Lee los id de data/prueba/ids.json, borra esos participantes (evaluacion,
// respuesta_test, propuesta_ia y respuesta_sus caen en cascada) y vacía el archivo.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/borrar-prueba.mjs

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const ARCHIVO = "data/prueba/ids.json";
const LOTE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const registro = existsSync(ARCHIVO) ? JSON.parse(readFileSync(ARCHIVO, "utf8")) : null;
const ids = registro?.participantes ?? [];
const evaluaciones = registro?.evaluaciones ?? [];
if (!ids.length) {
  console.log(`No hay datos de prueba que borrar (${ARCHIVO} está vacío o no existe).`);
  process.exit(0);
}
if (!ids.every((id) => UUID.test(id)) || !evaluaciones.every((id) => UUID.test(id))) {
  console.error(`✗ ${ARCHIVO} tiene id que no son UUID. No se borró nada.`);
  process.exit(1);
}

const lotes = (xs) => Array.from({ length: Math.ceil(xs.length / LOTE) }, (_, i) => xs.slice(i * LOTE, (i + 1) * LOTE));

async function contar(tabla, columna, valores) {
  let total = 0;
  for (const l of lotes(valores)) {
    const { count, error } = await db.from(tabla).select("*", { count: "exact", head: true }).in(columna, l);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    total += count ?? 0;
  }
  return total;
}

try {
  let borrados = 0;
  for (const l of lotes(ids)) {
    const { data, error } = await db.from("participante").delete().in("id", l).select("id");
    if (error) throw new Error(`participante: ${error.message}`);
    borrados += data.length;
  }

  // Comprobación: no debe quedar nada de lo sembrado.
  const quedan = {
    participante: await contar("participante", "id", ids),
    evaluacion: await contar("evaluacion", "id", evaluaciones),
    respuesta_test: await contar("respuesta_test", "evaluacion_id", evaluaciones),
    propuesta_ia: await contar("propuesta_ia", "evaluacion_id", evaluaciones),
    respuesta_sus: await contar("respuesta_sus", "evaluacion_id", evaluaciones),
  };
  const restos = Object.entries(quedan).filter(([, n]) => n > 0);
  if (restos.length) {
    console.error(`✗ Quedaron filas: ${restos.map(([t, n]) => `${t} ${n}`).join(", ")}. ${ARCHIVO} no se vació.`);
    process.exit(1);
  }

  writeFileSync(ARCHIVO, JSON.stringify({ participantes: [], evaluaciones: [], codigos: [] }, null, 2) + "\n");
  console.log(`✓ Borrados ${borrados} participantes de prueba (y sus evaluaciones en cascada). ${ARCHIVO} quedó vacío.`);

  // Las secuencias de códigos no se pueden devolver con la API: se indica el SQL.
  const { data: resto, error } = await db.from("participante").select("codigo");
  if (error) throw new Error(`participante: ${error.message}`);
  for (const [prefijo, secuencia] of [["P", "seq_codigo_pre"], ["U", "seq_codigo_uni"]]) {
    const num = (c) => (c.startsWith(`${prefijo}-`) ? Number(c.slice(2)) : NaN);
    const sembrados = (registro.codigos ?? []).map(num).filter(Number.isFinite);
    if (!sembrados.length) continue;
    const primero = Math.min(...sembrados);
    const posteriores = resto.map((r) => num(r.codigo)).filter((n) => n > primero);
    if (posteriores.length) {
      console.log(`  ${secuencia}: hay participantes reales con códigos posteriores; no conviene retrocederla.`);
    } else {
      const sql = primero > 1 ? `select setval('${secuencia}', ${primero - 1});` : `select setval('${secuencia}', 1, false);`;
      console.log(`  ${secuencia} avanzó con la siembra. Para devolverla, en el SQL Editor de Supabase: ${sql}`);
    }
  }
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
