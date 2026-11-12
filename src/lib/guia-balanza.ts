// Fase 4 · Pon en la balanza: la comparativa de las finalistas. Funciones puras: el servidor
// pasa un número por criterio y carrera (o null si no hay dato verificado) y aquí se decide en
// qué criterio destaca cada una. No se calcula una ganadora: el alumno elige (principio 0).
// Imports relativos con .ts para los tests de Node.
import { CRITERIOS, type Criterio, type ValorReaccion } from "./guia-tipos.ts";

export const NOMBRE_CRITERIO: Record<Criterio, string> = {
  gusto: "Lo que me entusiasmó",
  afinidad: "Lo que dice mi test",
  duracion: "Que dure menos",
  ingresos: "Ganar más al egresar",
  costo: "Que la pensión sea más baja",
  cercania: "Estudiar cerca de mi familia",
};

/** Cómo se mide cada criterio y si gana el mayor o el menor. */
export const DETALLE_CRITERIO: Record<Criterio, { mide: string; mejor: "mayor" | "menor" }> = {
  gusto: { mide: "tus reacciones a sus tarjetas (te entusiasma suma, te desanimaría resta)", mejor: "mayor" },
  afinidad: { mide: "el puntaje final de su familia en tu ranking", mejor: "mayor" },
  duracion: { mide: "los años de estudio según las universidades de tus lugares", mejor: "menor" },
  ingresos: { mide: "el ingreso más alto reportado para sus egresados", mejor: "mayor" },
  costo: { mide: "la pensión por ciclo más baja en tus lugares", mejor: "menor" },
  cercania: { mide: "las horas estimadas al lugar más cercano donde se ofrece", mejor: "menor" },
};

/** Un número por criterio (null = sin dato verificado). */
export type ValoresCarrera = { carrera_id: string } & Record<Criterio, number | null>;

/**
 * En qué criterios destaca cada carrera: la de mejor valor (empates incluidos). Solo si al menos
 * dos tienen dato y no todas valen lo mismo; si no, el criterio no distingue a ninguna.
 */
export function mejoresPorCriterio(vs: ValoresCarrera[]): Record<Criterio, string[]> {
  const r = {} as Record<Criterio, string[]>;
  for (const c of CRITERIOS) {
    const con = vs.filter((v) => v[c] != null && Number.isFinite(v[c]));
    const valores = con.map((v) => v[c] as number);
    if (con.length < 2 || Math.min(...valores) === Math.max(...valores)) {
      r[c] = [];
      continue;
    }
    const meta = DETALLE_CRITERIO[c].mejor === "mayor" ? Math.max(...valores) : Math.min(...valores);
    r[c] = con.filter((v) => v[c] === meta).map((v) => v.carrera_id);
  }
  return r;
}

/** Las prioridades del alumno en las que destaca la carrera, en el orden de sus prioridades. */
export const coincidencias = (carreraId: string, mejores: Record<Criterio, string[]>, prioridades: readonly Criterio[]) =>
  prioridades.filter((p) => mejores[p]?.includes(carreraId));

/** Gusto: +1 por cada «me entusiasma», −1 por cada «me desanimaría». null si no reaccionó a ninguna. */
export function puntajeGusto(reacciones: readonly ValorReaccion[]): number | null {
  if (!reacciones.length) return null;
  return reacciones.reduce((s, r) => s + (r === "entusiasma" ? 1 : r === "desanimaria" ? -1 : 0), 0);
}

/** Valor de un hecho de rango ({min, max}) o número; null si no se puede leer. */
export function valorNumerico(valor: unknown, cual: "min" | "max"): number | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string" && valor.trim() && Number.isFinite(Number(valor))) return Number(valor);
  if (valor && typeof valor === "object") {
    const v = (valor as Record<string, unknown>)[cual] ?? (valor as Record<string, unknown>)[cual === "min" ? "max" : "min"];
    return typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && Number.isFinite(Number(v)) ? Number(v) : null;
  }
  return null;
}
