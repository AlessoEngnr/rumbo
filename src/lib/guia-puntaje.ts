// Puntaje y ranking final de la guía (HU10, sección 6 de docs/guia-ia.md).
// Funciones puras: el servidor lee las notas y los perfiles (guia-puntaje-servidor.ts)
// y aquí solo se suma. Los imports son relativos y con .ts para que los tests de
// Node carguen el archivo directamente.
//
// Base   = afinidad de rankingFamilias (src/lib/perfil.ts) con el perfil del test.
// Ajuste = Σ reacciones + Σ ejes, acotado a [−15, +10].   Final = base + ajuste.
// No mueven el puntaje: lugar, motivo_carrera, presion ni el texto de los porqués.
import { EJES, VALORES_EJE, type Eje, type ValorReaccion } from "./guia-tipos.ts";

export const PUNTOS_REACCION: Record<ValorReaccion, number> = { entusiasma: 5, aceptaria: 0, desanimaria: -8 };
export const PUNTOS_EJE = { igual: 2, opuesto: -2 } as const;
export const AJUSTE_MIN = -15;
export const AJUSTE_MAX = 10;

/** Valor de un hecho perfil_* de la familia: uno de los dos polos del eje o «mixto». */
export type PoloPerfil = string;
/** Perfil de estilo de vida de una familia (hechos perfil_* vigentes). Un eje sin hecho no cuenta. */
export type PerfilFamilia = Partial<Record<Eje, PoloPerfil>>;

/** Lo que el cálculo necesita de una fila de nota_alumno. */
export type NotaPuntaje = {
  tipo: string;
  tarjeta_id?: string | null;
  carrera_id?: string | null;
  eje?: string | null;
  valor?: string | null;
  activa: boolean;
  created_at: string;
};

export type EntradaPuntaje = {
  notas: NotaPuntaje[];
  /** carrera_id → familia_id (null si la carrera aún no tiene familia). */
  familiaDeCarrera: Record<string, string | null>;
  /** familia_id → perfil (hechos perfil_* vigentes). */
  perfiles: Record<string, PerfilFamilia>;
};

export type DetalleAjuste =
  | { tipo: "reaccion"; tarjeta_id: string; carrera_id: string; valor: ValorReaccion; puntos: number }
  | { tipo: "eje"; eje: Eje; valor: string; perfil: PoloPerfil; puntos: number };

export type AjusteFamilia = {
  /** Ajuste ya acotado a [AJUSTE_MIN, AJUSTE_MAX]. */
  ajuste: number;
  /** Suma sin acotar (para depurar y para el detalle). */
  bruto: number;
  detalle: DetalleAjuste[];
};

const esReaccion = (v: unknown): v is ValorReaccion => typeof v === "string" && v in PUNTOS_REACCION;
const esEje = (e: unknown): e is Eje => typeof e === "string" && (EJES as string[]).includes(e);
const limitar = (x: number) => Math.min(AJUSTE_MAX, Math.max(AJUSTE_MIN, x));

/**
 * La última nota activa por clave. Normalmente hay una sola (índice uq_nota_activa),
 * pero si llegan varias manda la más reciente; a igual fecha, la que vino después.
 */
function ultimaPor<T extends NotaPuntaje>(notas: T[], clave: (n: T) => string | null | undefined): Map<string, T> {
  const ultimas = new Map<string, T>();
  for (const n of notas) {
    const k = clave(n);
    if (!n.activa || !k) continue;
    const previa = ultimas.get(k);
    if (!previa || n.created_at >= previa.created_at) ultimas.set(k, n);
  }
  return ultimas;
}

/** Puntos de un eje: igual al perfil +2, polo opuesto −2; mixto o sin_preferencia 0. */
export function puntosEje(eje: Eje, valorAlumno: string, perfil: PoloPerfil | undefined): number {
  const [poloA, poloB] = VALORES_EJE[eje];
  const polos: string[] = [poloA, poloB];
  if (!perfil || !polos.includes(perfil) || !polos.includes(valorAlumno)) return 0;
  return perfil === valorAlumno ? PUNTOS_EJE.igual : PUNTOS_EJE.opuesto;
}

/** Ajuste de una familia: reacciones a tarjetas de sus carreras + ejes contra su perfil. */
export function ajusteFamilia(familiaId: string, entrada: EntradaPuntaje): AjusteFamilia {
  const detalle: DetalleAjuste[] = [];

  const reacciones = ultimaPor(
    entrada.notas.filter((n) => n.tipo === "reaccion"),
    (n) => n.tarjeta_id,
  );
  for (const n of reacciones.values()) {
    if (!n.carrera_id || !esReaccion(n.valor)) continue;
    if (entrada.familiaDeCarrera[n.carrera_id] !== familiaId) continue;
    detalle.push({ tipo: "reaccion", tarjeta_id: n.tarjeta_id!, carrera_id: n.carrera_id, valor: n.valor, puntos: PUNTOS_REACCION[n.valor] });
  }

  const perfil = entrada.perfiles[familiaId] ?? {};
  const ejes = ultimaPor(
    entrada.notas.filter((n) => n.tipo === "eje"),
    (n) => n.eje,
  );
  // En el orden fijo de los ejes, para que el detalle sea estable.
  for (const eje of EJES) {
    const n = ejes.get(eje);
    const polo = perfil[eje];
    if (!n || !esEje(n.eje) || !n.valor || polo === undefined) continue;
    detalle.push({ tipo: "eje", eje, valor: n.valor, perfil: polo, puntos: puntosEje(eje, n.valor, polo) });
  }

  const bruto = detalle.reduce((s, d) => s + d.puntos, 0);
  return { ajuste: limitar(bruto), bruto, detalle };
}

/** Lo que rankingFinal necesita de cada fila de rankingFamilias. */
export type FamiliaBase = { id: string; orden: number; afinidad: number };

export type FamiliaFinal<F extends FamiliaBase> = F & { base: number; ajuste: number; final: number; detalle: DetalleAjuste[] };

/**
 * Ranking final: recibe el resultado de rankingFamilias(perfilDelTest, familias) y
 * le suma el ajuste de cada familia. Misma escala (enteros, base 0–100) y mismo
 * desempate que rankingFamilias: final desc → familia_carrera.orden → id.
 */
export function rankingFinal<F extends FamiliaBase>(base: F[], entrada: EntradaPuntaje): FamiliaFinal<F>[] {
  return base
    .map((f) => {
      const { ajuste, detalle } = ajusteFamilia(f.id, entrada);
      return { ...f, base: f.afinidad, ajuste, final: f.afinidad + ajuste, detalle };
    })
    .sort((a, b) => b.final - a.final || a.orden - b.orden || a.id.localeCompare(b.id));
}
