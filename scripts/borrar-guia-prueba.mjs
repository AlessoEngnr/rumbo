// Borra SOLO los hechos y tarjetas de prueba de la guía: los que tienen ref_externa con el prefijo PRUEBA-
// (los crea scripts/sembrar-guia-prueba.mjs; también los de cualquier CSV de prueba con ese prefijo).
//
// Antes de borrar revisa dos cosas, porque el borrado arrastra datos en cascada:
//   - que ninguna tarjeta real apunte a un hecho PRUEBA- (quedaría con un id colgando);
//   - que ningún participante haya reaccionado a una tarjeta PRUEBA- (sus notas se borrarían).
// Si encuentra algo, no borra nada, salvo que se pase --forzar.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/borrar-guia-prueba.mjs
//   node --env-file=.env.local scripts/borrar-guia-prueba.mjs --forzar

import { createClient } from "@supabase/supabase-js";
import { PREFIJO_PRUEBA } from "./lib/hechos-tarjetas.mjs";

const FORZAR = process.argv.includes("--forzar");
const PATRON = `${PREFIJO_PRUEBA}%`;

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

async function q(consulta, que) {
  const { data, count, error } = await consulta;
  if (error) throw new Error(`${que}: ${error.message}`);
  return { data: data ?? [], count };
}

try {
  const { data: tarjetas } = await q(db.from("tarjeta_realidad").select("id").like("ref_externa", PATRON), "tarjeta_realidad");
  const { data: hechos } = await q(db.from("hecho").select("id").like("ref_externa", PATRON), "hecho");
  if (!tarjetas.length && !hechos.length) {
    console.log("No hay hechos ni tarjetas de prueba (PRUEBA-) que borrar.");
    process.exit(0);
  }

  const problemas = [];
  if (hechos.length) {
    const { data: reales } = await q(
      db.from("tarjeta_realidad").select("id, ref_externa").or(`ref_externa.is.null,ref_externa.not.like.${PATRON}`).overlaps("hechos", hechos.map((h) => h.id)),
      "tarjeta_realidad",
    );
    if (reales.length) problemas.push(`${reales.length} tarjetas reales usan hechos de prueba: ${reales.map((t) => t.ref_externa ?? t.id).join(", ")}`);
  }
  if (tarjetas.length) {
    const { count } = await q(
      db.from("nota_alumno").select("*", { count: "exact", head: true }).in("tarjeta_id", tarjetas.map((t) => t.id)),
      "nota_alumno",
    );
    if (count) problemas.push(`${count} notas de participantes reaccionan a tarjetas de prueba y se borrarían con ellas`);
  }
  if (problemas.length) {
    problemas.forEach((p) => console.error(`⚠ ${p}`));
    if (!FORZAR) {
      console.error("✗ No se borró nada. Revísalo o vuelve a correr con --forzar.");
      process.exit(1);
    }
  }

  // Primero las tarjetas (apuntan a hechos), luego los hechos.
  const { data: t } = await q(db.from("tarjeta_realidad").delete().like("ref_externa", PATRON).select("id"), "tarjeta_realidad");
  const { data: h } = await q(db.from("hecho").delete().like("ref_externa", PATRON).select("id"), "hecho");

  const { count: quedanT } = await q(db.from("tarjeta_realidad").select("*", { count: "exact", head: true }).like("ref_externa", PATRON), "tarjeta_realidad");
  const { count: quedanH } = await q(db.from("hecho").select("*", { count: "exact", head: true }).like("ref_externa", PATRON), "hecho");
  if (quedanT || quedanH) {
    console.error(`✗ Quedaron ${quedanT} tarjetas y ${quedanH} hechos de prueba.`);
    process.exit(1);
  }
  console.log(`✓ Borradas ${t.length} tarjetas y ${h.length} hechos de prueba (PRUEBA-). No se tocó nada más.`);
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
