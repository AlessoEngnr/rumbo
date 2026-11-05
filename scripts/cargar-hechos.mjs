// Importa los hechos y las tarjetas de realidad que prepara el equipo (HU10, sección 13 de docs/guia-ia.md).
// Plantillas y reglas de llenado: data/plantillas/README.md.
//
// Cada fila se valida contra el catálogo y los atributos de la base. Las filas buenas se guardan
// (insertar o actualizar por ref_externa) como 'aprobado', creado_por 'humano' y verificado_el = ahora.
// Las filas con error no se guardan, pero el script sigue con las demás y al final muestra
// una tabla con lo insertado, lo actualizado y lo rechazado (fila, columna y motivo).
// Primero carga los hechos y luego las tarjetas, porque las tarjetas apuntan a hechos.
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/cargar-hechos.mjs --dry-run   → solo valida, no guarda nada
//   node --env-file=.env.local scripts/cargar-hechos.mjs             → valida y guarda
// Opciones:
//   --hechos <ruta>     (por defecto data/hechos.csv)
//   --tarjetas <ruta>   (por defecto data/tarjetas.csv)
//   --grupos <ruta>     (por defecto data/catalogo/grupos-carrera.csv)
// Si un archivo no existe, se salta. Termina con código 1 si hubo filas rechazadas.
//
// Grupos: si la columna carrera de una tarjeta es el nombre de un grupo, la tarjeta se copia a cada
// carrera del grupo, con la familia de esa carrera y ref_externa = {ref}-{carrera_id}.

import { existsSync } from "node:fs";
import { basename } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { COLUMNAS_GRUPOS, COLUMNAS_HECHOS, COLUMNAS_TARJETAS, cargarContexto, importar, imprimirResultados, leerCsv } from "./lib/hechos-tarjetas.mjs";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(nombre);
  if (i === -1) return porDefecto;
  if (!args[i + 1] || args[i + 1].startsWith("--")) { console.error(`✗ Falta la ruta después de ${nombre}`); process.exit(1); }
  return args[i + 1];
};
const RUTA_HECHOS = opcion("--hechos", "data/hechos.csv");
const RUTA_TARJETAS = opcion("--tarjetas", "data/tarjetas.csv");
const RUTA_GRUPOS = opcion("--grupos", "data/catalogo/grupos-carrera.csv");

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}

function leer(ruta, columnas) {
  if (!existsSync(ruta)) { console.log(`· ${ruta} no existe: se salta.`); return null; }
  try {
    const { filas, avisos } = leerCsv(ruta, columnas);
    avisos.forEach((a) => console.log(`⚠ ${a}`));
    console.log(`· ${ruta}: ${filas.length} filas`);
    return filas;
  } catch (e) {
    console.error(`✗ ${e.message}\nNo se guardó nada.`);
    process.exit(1);
  }
}

const hechos = leer(RUTA_HECHOS, COLUMNAS_HECHOS);
const tarjetas = leer(RUTA_TARJETAS, COLUMNAS_TARJETAS);
if (!hechos && !tarjetas) { console.log("No hay nada que cargar."); process.exit(0); }
const grupos = (tarjetas && leer(RUTA_GRUPOS, COLUMNAS_GRUPOS)) || [];

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
try {
  const ctx = await cargarContexto(db, { grupos: grupos.map((f) => f.datos) });
  console.log("");
  const resultados = await importar({ db, ctx, hechos, tarjetas, dryRun: DRY_RUN, nombreHechos: basename(RUTA_HECHOS), nombreTarjetas: basename(RUTA_TARJETAS) });
  imprimirResultados(resultados, { dryRun: DRY_RUN });
  process.exitCode = resultados.some((r) => r.resultado === "rechazado") ? 1 : 0;
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
