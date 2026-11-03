// Pestañas Usabilidad (SUS) y Reporte estadístico (HU14) y exportación (HU15).
// Sin dependencias de servidor: tipos de GET /api/panel/usabilidad y
// GET /api/panel/reporte, textos del SUS y reglas de interpretación.
// respuesta_sus (migración 0001): i1 … i10 de 1 a 5 y puntaje = 2.5 × Σ (Brooke).
import type { Dimension } from "@/lib/test";
import type { Filtros, Grupo } from "@/lib/panel-resultados";
import type { ResultadoChi, ResultadoLevene, ResultadoMW, ResultadoSW, ResultadoT } from "@/lib/estadistica";

/** Ítems del SUS en versión corta (prototipo v2). Los pares son negativos: ahí, un valor bajo es mejor. */
export const SUS_CORTO = [
  "Lo usaría con frecuencia",
  "Innecesariamente complejo",
  "Fácil de usar",
  "Necesitaría apoyo técnico",
  "Funciones bien integradas",
  "Demasiada inconsistencia",
  "Se aprende rápido",
  "Muy difícil de usar",
  "Me sentí seguro",
  "Tuve que aprender mucho",
] as const;
export const susNegativo = (i: number) => i % 2 === 1; // índice 0 = ítem 1

/** Referencia habitual del SUS (promedio de Sauro). */
export const SUS_REFERENCIA = 68;

/** Escala adjetival de Bangor, Kortum y Miller (2009). */
export const BANGOR = [
  { min: 85.5, nombre: "Excelente", tono: "good" },
  { min: 71.4, nombre: "Bueno", tono: "good" },
  { min: 50.9, nombre: "Aceptable", tono: "warn" },
  { min: 35.7, nombre: "Pobre", tono: "bad" },
] as const;
export function adjetivoBangor(sus: number): { nombre: string; tono: "good" | "warn" | "bad" } {
  return BANGOR.find((b) => sus >= b.min) ?? { nombre: "Muy pobre", tono: "bad" };
}

/** Mínimo de evaluaciones válidas por grupo para correr las pruebas. */
export const MINIMO_POR_GRUPO = 4;
export const ALFA = 0.05;

// ---------------------------------------------------------------------
// Respuestas
// ---------------------------------------------------------------------

export type ResumenSus = {
  n: number;
  puntos: { codigo: string; sus: number }[];
  media: number | null;
  de: number | null;
  mediana: number | null;
  q1: number | null;
  q3: number | null;
  /** % de participantes con SUS ≥ 68. */
  pct_sobre_68: number | null;
  /** Participantes por tramo de 10 puntos (0–10 … 90–100; el 100 cae en el último). */
  histograma: number[];
  /** Promedio 1–5 de cada ítem. */
  items: (number | null)[];
  /** Participantes que marcaron 1, 2, 3, 4 y 5 en la utilidad. */
  utilidad: number[];
  utilidad_media: number | null;
};

/** GET /api/panel/usabilidad. Solo evaluaciones válidas con SUS. */
export type RespuestaUsabilidad = { filtros: Filtros; grupos: Record<Grupo, ResumenSus> };

export type Descriptivos = {
  n: number;
  media: number | null;
  de: number | null;
  mediana: number | null;
  min: number | null;
  max: number | null;
  ic95: [number, number] | null;
};

export type PruebaIndicada = "student" | "welch" | "mw";

export type PruebasSus = {
  shapiro: Record<Grupo, ResultadoSW | null>;
  levene: ResultadoLevene;
  student: ResultadoT;
  welch: ResultadoT;
  mw: ResultadoMW;
  d: number;
  normales: boolean;
  varianzas_iguales: boolean;
  indicada: PruebaIndicada;
  p: number;
  rechaza_h0: boolean;
  efecto: { tipo: "d" | "r"; valor: number; etiqueta: string };
};

/** GET /api/panel/reporte. El filtro de grupo no se usa: el reporte compara los dos grupos. */
export type RespuestaReporte = {
  filtros: Filtros;
  /** true si los dos grupos tienen al menos MINIMO_POR_GRUPO válidas con SUS. */
  suficiente: boolean;
  descriptivos: Record<Grupo, Descriptivos>;
  pruebas: PruebasSus | null;
  familias: { id: string; nombre: string; n: Record<Grupo, number> }[];
  n_familias: Record<Grupo, number>;
  chi: ResultadoChi | null;
  dimensiones: { dimension: Dimension; media: Record<Grupo, number | null>; diferencia: number | null; welch: ResultadoT | null }[];
  /** Filas que tendría el CSV con estos filtros (válidas). */
  filas_csv: number;
};

export const NOMBRE_PRUEBA: Record<PruebaIndicada, string> = {
  student: "t de Student",
  welch: "t de Welch",
  mw: "U de Mann-Whitney",
};

/** "< .001" o ".023", como en APA. */
export function formatoP(p: number | null | undefined) {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  return p < 0.001 ? "< .001" : p.toFixed(3).replace(/^0/, "");
}
