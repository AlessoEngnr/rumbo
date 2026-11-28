// Encuesta final (HU12): SUS de Brooke + utilidad del resultado. Refleja los
// checks de respuesta_sus (i1 … i10 entre 1 y 5) y evaluacion.utilidad (1 a 5)
// de supabase/migrations/0001. El puntaje SUS lo calcula la base (columna
// generada respuesta_sus.puntaje): aquí no se calcula ni se envía.
// Sin imports a propósito: la usan la pantalla, la ruta API y los tests de Node.

/** Las 10 afirmaciones del SUS en español, en el orden de Brooke (prototipo v2, SUS_ITEMS). No reordenar. */
export const SUS_ITEMS = [
  "Creo que me gustaría utilizar este sistema con frecuencia.",
  "Encontré el sistema innecesariamente complejo.",
  "Pensé que el sistema era fácil de usar.",
  "Creo que necesitaría el apoyo de una persona con conocimientos técnicos para poder utilizar este sistema.",
  "Encontré que las diversas funciones de este sistema estaban bien integradas.",
  "Pensé que había demasiada inconsistencia en este sistema.",
  "Imagino que la mayoría de las personas aprendería a utilizar este sistema muy rápidamente.",
  "Encontré el sistema muy difícil de utilizar.",
  "Me sentí muy seguro al utilizar el sistema.",
  "Necesité aprender muchas cosas antes de poder empezar a utilizar este sistema.",
] as const;

/** Las 10 afirmaciones originales de Brooke (1996), para el botón EN. Mismo orden que SUS_ITEMS: no reordenar. */
export const SUS_ITEMS_EN = [
  "I think that I would like to use this system frequently.",
  "I found the system unnecessarily complex.",
  "I thought the system was easy to use.",
  "I think that I would need the support of a technical person to be able to use this system.",
  "I found the various functions in this system were well integrated.",
  "I thought there was too much inconsistency in this system.",
  "I would imagine that most people would learn to use this system very quickly.",
  "I found the system very cumbersome to use.",
  "I felt very confident using the system.",
  "I needed to learn a lot of things before I could get going with this system.",
] as const;

export const TOTAL_SUS = SUS_ITEMS.length;
export const ESCALA_MIN = 1;
export const ESCALA_MAX = 5;
export const EXTREMOS_SUS = ["Totalmente en desacuerdo", "Totalmente de acuerdo"] as const;
export const PREGUNTA_UTILIDAD = "¿Qué tan útil te pareció tu resultado?";
export const EXTREMOS_UTILIDAD = ["Nada útil", "Muy útil"] as const;
export const EXTREMOS_SUS_EN = ["Strongly disagree", "Strongly agree"] as const;
export const PREGUNTA_UTILIDAD_EN = "How useful did you find your result?";
export const EXTREMOS_UTILIDAD_EN = ["Not useful at all", "Very useful"] as const;

/** Respuestas en curso: null = sin responder. */
export type Borrador = { sus: (number | null)[]; utilidad: number | null };

/** POST /api/encuesta */
export type SolicitudEncuesta = { evaluacion_id: string; respuestas: number[]; utilidad: number };
export type RespuestaEncuesta = { codigo: string };
/** GET /api/encuesta?evaluacion=<id> */
export type EstadoEncuesta = {
  codigo: string;
  estado: "en_curso" | "completa" | "excluida";
  /** El test ya está terminado (ini_* guardado). */
  perfil_inicial: boolean;
  /** La guía ya está terminada (guia_sesion.terminada_at): recién entonces se responde la encuesta. */
  guia_terminada: boolean;
};

export const borradorVacio = (): Borrador => ({ sus: Array(TOTAL_SUS).fill(null), utilidad: null });

const enEscala = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= ESCALA_MIN && x <= ESCALA_MAX;

/** Cuántas de las 11 respuestas (10 del SUS + utilidad) faltan. */
export const faltantes = (b: Borrador) => b.sus.filter((v) => v === null).length + (b.utilidad === null ? 1 : 0);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valida el cuerpo de POST /api/encuesta. */
export function validarEncuesta(
  cuerpo: unknown,
): { error: string } | { datos: SolicitudEncuesta } {
  if (typeof cuerpo !== "object" || cuerpo === null) return { error: "La solicitud no es válida." };
  const b = cuerpo as Record<string, unknown>;
  if (typeof b.evaluacion_id !== "string" || !UUID.test(b.evaluacion_id)) {
    return { error: "Falta el identificador de tu evaluación o no es válido." };
  }
  if (!Array.isArray(b.respuestas) || b.respuestas.length !== TOTAL_SUS) {
    return { error: `Debes enviar las ${TOTAL_SUS} respuestas de la encuesta.` };
  }
  const mala = b.respuestas.findIndex((v) => !enEscala(v));
  if (mala !== -1) {
    return { error: `La respuesta a la afirmación ${mala + 1} debe ser un número entero del ${ESCALA_MIN} al ${ESCALA_MAX}.` };
  }
  if (!enEscala(b.utilidad)) {
    return { error: `La utilidad del resultado debe ser un número entero del ${ESCALA_MIN} al ${ESCALA_MAX}.` };
  }
  return { datos: { evaluacion_id: b.evaluacion_id, respuestas: b.respuestas as number[], utilidad: b.utilidad } };
}

/** Columnas i1 … i10 de respuesta_sus, en orden. */
export const filaSus = (respuestas: number[]) =>
  Object.fromEntries(respuestas.map((v, i) => [`i${i + 1}`, v])) as Record<`i${number}`, number>;

// ---------------------------------------------------------------------
// Borrador en sessionStorage (para no perder lo marcado si recarga)
// ---------------------------------------------------------------------

/** Clave de sessionStorage con las respuestas pendientes; se borra al enviar. */
export const CLAVE_BORRADOR = "rumbo.encuesta";

/** Lee el borrador guardado para esta evaluación; descarta valores fuera de escala. */
export function leerBorrador(evaluacionId: string): Borrador {
  try {
    const crudo = JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR) ?? "null") as
      | { evaluacionId?: unknown; sus?: unknown; utilidad?: unknown }
      | null;
    if (!crudo || crudo.evaluacionId !== evaluacionId || !Array.isArray(crudo.sus)) return borradorVacio();
    const guardadas = crudo.sus as unknown[];
    const sus = Array.from({ length: TOTAL_SUS }, (_, i) => {
      const v = guardadas[i];
      return enEscala(v) ? v : null;
    });
    return { sus, utilidad: enEscala(crudo.utilidad) ? crudo.utilidad : null };
  } catch {
    return borradorVacio();
  }
}

export function guardarBorrador(evaluacionId: string, b: Borrador) {
  try {
    sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ evaluacionId, ...b }));
  } catch {
    // Sin sessionStorage: las respuestas siguen en memoria.
  }
}

export function borrarBorrador() {
  try {
    sessionStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    // Nada que borrar.
  }
}
