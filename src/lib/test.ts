// Reglas del mini test (HU07, Mini-IP de O*NET). Reflejan los checks de
// item_test, respuesta_test y evaluacion (supabase/migrations/0001). Sin
// dependencias de servidor: la pantalla del test y las rutas API las comparten.

export const DIMENSIONES = ["R", "I", "A", "S", "E", "C"] as const;
export type Dimension = (typeof DIMENSIONES)[number];

export const TOTAL_ITEMS = 30;

/** Etiquetas oficiales de la escala; el valor es la posición + 1 (1 a 5). */
export const ESCALA = ["Me disgusta mucho", "Me disgusta", "No estoy seguro", "Me gusta", "Me gusta mucho"] as const;

/** Escala original en inglés del O*NET Interest Profiler (botón EN). Mismo orden: 1 a 5. */
export const ESCALA_EN = ["Strongly Dislike", "Dislike", "Unsure", "Like", "Strongly Like"] as const;

/**
 * Los 30 ítems del Mini-IP en su redacción original en inglés (Rounds et al., 2016, Apéndice A),
 * por número de ítem: el orden coincide con data/test/item_test.csv. Solo se muestran con el botón EN;
 * la base guarda y puntúa por número, así que el idioma no cambia el resultado.
 */
export const ITEMS_EN: Record<number, string> = {
  1: "Build kitchen cabinets",
  2: "Develop a new medicine",
  3: "Write books or plays",
  4: "Help people with personal or emotional problems",
  5: "Manage a department within a large company",
  6: "Install software across computers on a large network",
  7: "Repair household appliances",
  8: "Study ways to reduce water pollution",
  9: "Compose or arrange music",
  10: "Give career guidance to people",
  11: "Start your own business",
  12: "Operate a calculator",
  13: "Assemble electronic parts",
  14: "Conduct chemical experiments",
  15: "Create special effects for movies",
  16: "Perform rehabilitation therapy",
  17: "Negotiate business contracts",
  18: "Keep shipping and receiving records",
  19: "Drive a truck to deliver packages to offices and homes",
  20: "Examine blood samples using a microscope",
  21: "Paint sets for plays",
  22: "Do volunteer work at a non-profit organization",
  23: "Market a new line of clothing",
  24: "Inventory supplies using a hand-held computer",
  25: "Test the quality of parts before shipment",
  26: "Develop a way to better predict the weather",
  27: "Write scripts for movies or television shows",
  28: "Teach a high-school class",
  29: "Sell merchandise at a department store",
  30: "Stamp, sort, and distribute mail for an organization",
};

export type ItemTest = { numero: number; dimension: Dimension; texto: string };
export type RespuestaItem = { item_numero: number; valor: number };
/** Perfil inicial por dimensión, de 0 a 100. */
export type Perfil = Record<Dimension, number>;

/** GET /api/test/respuestas: perfil es null mientras el test no se completa; estado = evaluacion.estado. */
export type EstadoTest = { respuestas: RespuestaItem[]; perfil: Perfil | null; estado: "en_curso" | "completa" | "excluida" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ERROR_EVALUACION = "Falta el identificador de tu evaluación o no es válido.";

export function evaluacionValida(id: unknown): id is string {
  return typeof id === "string" && UUID.test(id);
}

/** Valida el cuerpo de PUT /api/test/respuestas. */
export function validarRespuesta(
  cuerpo: unknown,
): { error: string } | { datos: { evaluacion_id: string; item_numero: number; valor: number } } {
  if (typeof cuerpo !== "object" || cuerpo === null) return { error: "La solicitud no es válida." };
  const b = cuerpo as Record<string, unknown>;
  if (!evaluacionValida(b.evaluacion_id)) return { error: ERROR_EVALUACION };
  const n = b.item_numero;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > TOTAL_ITEMS) {
    return { error: `El número de actividad debe ser un entero entre 1 y ${TOTAL_ITEMS}.` };
  }
  const v = b.valor;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > ESCALA.length) {
    return { error: "La respuesta debe ser un valor entero entre 1 y 5." };
  }
  return { datos: { evaluacion_id: b.evaluacion_id, item_numero: n, valor: v } };
}

/** P = (S − 5) / 20 × 100, con S la suma de los 5 ítems de cada dimensión. */
export function calcularPerfil(items: ItemTest[], respuestas: RespuestaItem[]): Perfil {
  const dimPorItem = new Map(items.map((i) => [i.numero, i.dimension]));
  const suma = Object.fromEntries(DIMENSIONES.map((d) => [d, 0])) as Perfil;
  for (const r of respuestas) {
    const d = dimPorItem.get(r.item_numero);
    if (d) suma[d] += r.valor;
  }
  return Object.fromEntries(DIMENSIONES.map((d) => [d, Math.round(((suma[d] - 5) / 20) * 100)])) as Perfil;
}
