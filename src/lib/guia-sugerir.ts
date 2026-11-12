// Fase 3 · Abre y elige: qué carreras se le pueden sugerir al alumno y cuáles elige la regla
// cuando no hay IA. Funciones puras: el servidor pasa el catálogo, el ranking final y los
// lugares; la IA (guia-ia.ts) solo puede elegir entre estas candidatas. Imports relativos con
// .ts para los tests de Node.
import { MAX_SUGERIDAS } from "./guia-agenda.ts";
import { carrerasDeFamilia, ofertaEnLugares, type CarreraCatalogoGuia, type OfertaLugar } from "./guia-estado.ts";
import { lista } from "./guia-textos.ts";
import type { CarreraSugerida } from "./guia-tipos.ts";

/** Familias del ranking final de las que se toman candidatas, y cuántas por familia. */
export const FAMILIAS_CANDIDATAS = 3;
export const CANDIDATAS_POR_FAMILIA = 6;
export const MAX_RAZON = 220;

export type Candidata = {
  id: string;
  nombre: string;
  familia_id: string;
  familia: string;
  /** Oferta en los lugares del alumno (siempre al menos uno). */
  oferta: OfertaLugar[];
  /** Tarjetas que vería en la fase 3 (propias o de su familia). */
  tarjetas: number;
};

/**
 * Carreras viables que el alumno no revisó: de sus familias más altas en el ranking final
 * (hasta 3 familias con alguna carrera disponible), ofertadas en sus lugares y sin las que ya
 * son foco. Dentro de cada familia, primero las que tienen tarjetas y luego por oferta.
 */
export function candidatasSugerencia(a: {
  catalogo: CarreraCatalogoGuia[];
  /** Ranking final, de mayor a menor. */
  ranking: { id: string; nombre: string }[];
  lugares: string[];
  nombresLugar: Record<string, string>;
  excluir: Iterable<string>;
  tarjetasDe: (carreraId: string, familiaId: string) => number;
}): Candidata[] {
  const fuera = new Set(a.excluir);
  const r: Candidata[] = [];
  let familias = 0;
  for (const f of a.ranking) {
    if (familias >= FAMILIAS_CANDIDATAS) break;
    const de = carrerasDeFamilia(a.catalogo, f.id, a.lugares)
      .en.filter((c) => !fuera.has(c.id))
      .map((c, i) => ({ c, i, t: a.tarjetasDe(c.id, f.id) }))
      .sort((x, y) => Number(y.t > 0) - Number(x.t > 0) || x.i - y.i)
      .slice(0, CANDIDATAS_POR_FAMILIA);
    if (!de.length) continue;
    familias++;
    for (const { c, t } of de) {
      r.push({ id: c.id, nombre: c.nombre, familia_id: f.id, familia: f.nombre, oferta: ofertaEnLugares(c, a.lugares, a.nombresLugar), tarjetas: t });
    }
  }
  return r;
}

/** Sin IA (o si falla): la primera candidata de cada familia, en el orden del ranking. */
export function sugerirPorRegla(candidatas: Candidata[]): CarreraSugerida[] {
  const vistas = new Set<string>();
  const r: CarreraSugerida[] = [];
  for (const c of candidatas) {
    if (r.length >= MAX_SUGERIDAS) break;
    if (vistas.has(c.familia_id)) continue;
    vistas.add(c.familia_id);
    r.push({ carrera_id: c.id, razon: razonPorRegla(c), origen: "regla" });
  }
  // Si hay menos de 3 familias, se completa con las siguientes candidatas.
  for (const c of candidatas) {
    if (r.length >= MAX_SUGERIDAS) break;
    if (!r.some((s) => s.carrera_id === c.id)) r.push({ carrera_id: c.id, razon: razonPorRegla(c), origen: "regla" });
  }
  return r;
}

export const razonPorRegla = (c: Candidata) =>
  `Es de ${c.familia}, una de tus familias más afines después de lo que viste, y se ofrece en ${lista(c.oferta.map((o) => o.nombre))}.`;
