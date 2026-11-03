// Reglas del mini test (HU07, Mini-IP de O*NET). Reflejan los checks de
// item_test, respuesta_test y evaluacion (supabase/migrations/0001). Sin
// dependencias de servidor: la pantalla del test y las rutas API las comparten.

export const DIMENSIONES = ["R", "I", "A", "S", "E", "C"] as const;
export type Dimension = (typeof DIMENSIONES)[number];

export const TOTAL_ITEMS = 30;

/** Etiquetas oficiales de la escala; el valor es la posición + 1 (1 a 5). */
export const ESCALA = ["Me disgusta mucho", "Me disgusta", "No estoy seguro", "Me gusta", "Me gusta mucho"] as const;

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
