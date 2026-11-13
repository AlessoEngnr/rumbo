// Agenda de la guía (HU10, secciones 3, 4 y 8 de docs/guia-ia.md): qué falta en
// cada fase, cuál es el siguiente pendiente (objetivo_turno) y si se puede avanzar.
// Funciones puras: el servidor arma EstadoAgenda con guia_sesion, las notas
// activas, los trayectos y las tarjetas, y aquí solo se decide. Los imports son
// relativos y con .ts para que los tests de Node carguen el archivo directamente.
import { mismaCiudad, type Trayecto } from "./guia-lugares.ts";
import { EJES, VALORES_EJE, type Eje } from "./guia-tipos.ts";
import type { PerfilFamilia } from "./guia-puntaje.ts";

/** Más de estas horas (o sin carretera) y la agenda pide la nota `lugar` (sección 3). */
export const HORAS_LEJANIA = 1.5;
/** Máximo de focos en la fase 2: 4 carreras en mente + 1 de la familia n.º 1 del test. */
export const MAX_FOCOS = 5;
/** Solo las primeras tarjetas del foco son obligatorias (reacción y porqué); el resto es opcional. */
export const TARJETAS_OBLIGATORIAS = 2;
/** Fase 3: carreras que Rumbo sugiere (las que no había considerado). */
export const MAX_SUGERIDAS = 3;
/** Fase 3: carreras que el alumno pone en la balanza (fase 4). */
export const MAX_FINALISTAS = 5;
export const MIN_FINALISTAS = 2;

// ---------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------

/** Lo que la agenda necesita de una fila de nota_alumno. */
export type NotaAgenda = {
  tipo: string;
  departamento?: string | null;
  carrera_id?: string | null;
  tarjeta_id?: string | null;
  presion?: string | null;
  eje?: string | null;
  valor?: string | null;
  resumen?: string | null;
  activa: boolean;
};

/** Lo que la agenda necesita de una fila de tarjeta_realidad. */
export type TarjetaAgenda = {
  id: string;
  familia_id: string;
  carrera_id: string | null;
  tipo: "duro" | "engancha";
  orden: number;
  activa: boolean;
};

export type EstadoAgenda = {
  /** guia_sesion.fase_actual (las fases 4 y 5 aún no existen). */
  fase: number;
  residencia_provincia: string | null;
  lugares_estudio: string[];
  lugares_no_sabe: boolean;
  carreras_en_mente: string[];
  no_sabe_carreras: boolean;
  presiones: string[];
  foco_actual: string | null;
  notas: NotaAgenda[];
  /** Departamento de estudio → trayecto desde la provincia de residencia (null o ausente si no está calculado). */
  trayectos: Record<string, Trayecto | null | undefined>;
  /** carrera_id → familia_id, al menos para las carreras en mente y las candidatas de la familia n.º 1. */
  familiaDeCarrera: Record<string, string | null>;
  /** Familia n.º 1 del test (rankingFamilias con el perfil inicial, sin ajuste). */
  familiaTop1Test: string | null;
  /** Carreras de esa familia ofertadas en lugaresDeBusqueda, en el orden en que se muestran. */
  carrerasTop1EnLugares: string[];
  /** Tarjetas activas de los focos (por carrera_id) y de sus familias (carrera_id null). */
  tarjetas: TarjetaAgenda[];
  /** familia_id → perfil (hechos perfil_* vigentes), para elegir el eje del foco. */
  perfiles: Record<string, PerfilFamilia>;
  /** Fase 3: carreras sugeridas por Rumbo (solo los id de guia_sesion.sugeridas). */
  sugeridas: string[];
  /** Fase 3: carreras que el alumno puso en la balanza (guia_sesion.finalistas). */
  finalistas: string[];
  /** Fase 4: lo que más le importa al comparar, y su primera opción y plan B. */
  prioridades: string[];
  eleccion: string | null;
  plan_b: string | null;
  /** Fase 5: universidad (oferta) elegida para la primera opción y su primer paso. */
  universidad: string | null;
  primer_paso: string | null;
  /** Ofertas de su primera opción en sus lugares (de entre ellas elige la universidad). */
  ofertasEleccion: string[];
};

// ---------------------------------------------------------------------
// Pendientes y objetivos (objetivo_turno.tipo, sección 9)
// ---------------------------------------------------------------------

export type PendienteFase1 =
  | { tipo: "residencia"; ok: boolean }
  | { tipo: "lugares"; ok: boolean }
  | { tipo: "lejania"; departamento: string; ok: boolean }
  | { tipo: "elegir"; ok: boolean }
  | { tipo: "motivo"; carrera_id: string; ok: boolean }
  | { tipo: "presion"; presion: string; ok: boolean };

export type PendienteFoco =
  | { tipo: "reaccion"; carrera_id: string; tarjeta_id: string; ok: boolean }
  | { tipo: "porque"; carrera_id: string; tarjeta_id: string; ok: boolean }
  | { tipo: "eje"; carrera_id: string; eje: Eje; ok: boolean };

export type PendienteFinalistas = { tipo: "finalistas"; ok: boolean };

export type PendienteFase4 =
  | { tipo: "prioridades"; ok: boolean }
  | { tipo: "eleccion"; ok: boolean }
  | { tipo: "plan_b"; ok: boolean }
  | { tipo: "porque_eleccion"; carrera_id: string; ok: boolean };

export type PendienteFase5 = { tipo: "universidad"; carrera_id: string; ok: boolean } | { tipo: "primer_paso"; ok: boolean };

export type Pendiente = PendienteFase1 | PendienteFoco | PendienteFinalistas | PendienteFase4 | PendienteFase5;

type SinOk<T> = T extends unknown ? Omit<T, "ok"> : never;
export type Objetivo =
  | SinOk<Pendiente>
  | { tipo: "listo1" }
  | { tipo: "otro_foco"; carrera_id: string }
  | { tipo: "listo2" }
  | { tipo: "listo3" }
  | { tipo: "listo4" }
  | { tipo: "listo5" };

const sinOk = <T extends { ok: boolean }>({ ok, ...resto }: T) => {
  void ok;
  return resto as SinOk<T>;
};

const activas = (e: EstadoAgenda, tipo: string) => e.notas.filter((n) => n.activa && n.tipo === tipo);
const tieneNota = (e: EstadoAgenda, tipo: string, f: (n: NotaAgenda) => boolean) => activas(e, tipo).some(f);
const unicos = <T>(xs: T[]) => [...new Set(xs)];

// ---------------------------------------------------------------------
// Lugares
// ---------------------------------------------------------------------

/** Departamento (2 dígitos) de la provincia de residencia (4 dígitos). */
export const departamentoDe = (provincia: string | null) => (provincia ? provincia.slice(0, 2) : null);

/** Lugares donde se buscan carreras: los de estudio o, si no hay, el departamento de residencia. */
export function lugaresDeBusqueda(e: Pick<EstadoAgenda, "lugares_estudio" | "residencia_provincia">): string[] {
  if (e.lugares_estudio.length) return [...e.lugares_estudio];
  const d = departamentoDe(e.residencia_provincia);
  return d ? [d] : [];
}

/**
 * ¿Hay que preguntar por la lejanía? Sí si el trayecto supera 1,5 h o no tiene
 * carretera. Sin trayecto calculado no se pregunta: la IA no tendría el estimado.
 */
export function pideLejania(t: Trayecto | null | undefined): boolean {
  if (!t) return false;
  if (t.sin_ruta || t.horas == null) return true;
  if (mismaCiudad(t)) return false;
  return t.horas > HORAS_LEJANIA;
}

// ---------------------------------------------------------------------
// Fase 1 · Punto de partida (sección 3)
// ---------------------------------------------------------------------

/** Pendientes de la fase 1 en el orden de la sección 3, cada uno con ok. */
export function pendientesFase1(e: EstadoAgenda): PendienteFase1[] {
  const p: PendienteFase1[] = [];
  p.push({ tipo: "residencia", ok: !!e.residencia_provincia });
  p.push({ tipo: "lugares", ok: e.lugares_estudio.length > 0 || e.lugares_no_sabe });
  for (const d of unicos(e.lugares_estudio)) {
    if (!pideLejania(e.trayectos[d])) continue;
    p.push({ tipo: "lejania", departamento: d, ok: tieneNota(e, "lugar", (n) => n.departamento === d) });
  }
  p.push({ tipo: "elegir", ok: e.carreras_en_mente.length > 0 || e.no_sabe_carreras });
  for (const c of unicos(e.carreras_en_mente)) {
    p.push({ tipo: "motivo", carrera_id: c, ok: tieneNota(e, "motivo_carrera", (n) => n.carrera_id === c) });
  }
  for (const x of unicos(e.presiones.filter((x) => x !== "nada"))) {
    p.push({ tipo: "presion", presion: x, ok: tieneNota(e, "presion", (n) => n.presion === x) });
  }
  return p;
}

// ---------------------------------------------------------------------
// Fase 2 · Conoce la realidad (sección 4)
// ---------------------------------------------------------------------

/**
 * Focos: las carreras en mente y, si ninguna es de la familia n.º 1 del test, la
 * primera carrera de esa familia ofertada en los lugares. Máximo 5.
 */
export function focosFase2(e: EstadoAgenda): string[] {
  const focos = unicos(e.carreras_en_mente);
  const top = e.familiaTop1Test;
  if (top && !focos.some((c) => e.familiaDeCarrera[c] === top)) {
    const extra = e.carrerasTop1EnLugares.find((c) => !focos.includes(c));
    if (extra) focos.push(extra);
  }
  return focos.slice(0, MAX_FOCOS);
}

// ---------------------------------------------------------------------
// Fase 3 · Abre y elige
// ---------------------------------------------------------------------

/** Focos de la fase 3: las sugeridas que no son ya un foco de la fase 2. Máximo 3. */
export function focosFase3(e: EstadoAgenda): string[] {
  const f2 = new Set(focosFase2(e));
  return unicos(e.sugeridas).filter((c) => !f2.has(c)).slice(0, MAX_SUGERIDAS);
}

/** Focos de las fases 2 y 3, en ese orden (el reparto de ejes y las tarjetas usan todos). */
export const todosLosFocos = (e: EstadoAgenda) => [...focosFase2(e), ...focosFase3(e)];

/** Focos de la fase en pantalla: en la 2, los suyos; en la 3, los sugeridos; en la 1 y la 4, ninguno de pestaña. */
export const focosDeFase = (e: EstadoAgenda) => (e.fase >= 4 ? [] : e.fase === 3 ? focosFase3(e) : focosFase2(e));

/** Lo que se puede poner en la balanza: las carreras que revisó en la fase 2 y las sugeridas. */
export const candidatasFinalistas = (e: EstadoAgenda) => todosLosFocos(e);

/** Finalistas que siguen siendo candidatas (si quitó una carrera en la fase 1, sale de la balanza). */
export function finalistasVigentes(e: EstadoAgenda): string[] {
  const c = new Set(candidatasFinalistas(e));
  return unicos(e.finalistas).filter((x) => c.has(x)).slice(0, MAX_FINALISTAS);
}

/** Cuántas finalistas pide la agenda: 2, o todas las candidatas si hay menos. */
export const minFinalistas = (e: EstadoAgenda) => Math.min(MIN_FINALISTAS, candidatasFinalistas(e).length);

/** Pendientes de la fase 3: los de cada carrera sugerida y, al final, elegir las finalistas. */
export function pendientesFase3(e: EstadoAgenda): (PendienteFoco | PendienteFinalistas)[] {
  const p: (PendienteFoco | PendienteFinalistas)[] = focosFase3(e).flatMap((c) => pendientesFoco(c, e));
  p.push({ tipo: "finalistas", ok: finalistasVigentes(e).length >= minFinalistas(e) });
  return p;
}

// ---------------------------------------------------------------------
// Fase 4 · Pon en la balanza
// ---------------------------------------------------------------------

/** Primera opción vigente (una finalista) o null. */
export const eleccionVigente = (e: EstadoAgenda) => (e.eleccion && finalistasVigentes(e).includes(e.eleccion) ? e.eleccion : null);

/** Plan B vigente (otra finalista) o null. */
export const planBVigente = (e: EstadoAgenda) =>
  e.plan_b && e.plan_b !== eleccionVigente(e) && finalistasVigentes(e).includes(e.plan_b) ? e.plan_b : null;

/**
 * Pendientes de la fase 4: qué le importa (al menos un criterio), su primera opción, su plan B
 * (si tiene 2 o más finalistas) y por qué eligió la primera. Sin finalistas, solo las prioridades.
 */
export function pendientesFase4(e: EstadoAgenda): PendienteFase4[] {
  const p: PendienteFase4[] = [{ tipo: "prioridades", ok: e.prioridades.length > 0 }];
  const finalistas = finalistasVigentes(e);
  if (!finalistas.length) return p;
  const eleccion = eleccionVigente(e);
  p.push({ tipo: "eleccion", ok: !!eleccion });
  if (finalistas.length >= 2) p.push({ tipo: "plan_b", ok: !!planBVigente(e) });
  if (eleccion) {
    p.push({ tipo: "porque_eleccion", carrera_id: eleccion, ok: tieneNota(e, "eleccion", (n) => n.carrera_id === eleccion) });
  }
  return p;
}

// ---------------------------------------------------------------------
// Fase 5 · Tu plan
// ---------------------------------------------------------------------

/** Universidad elegida si sigue siendo una oferta de su primera opción en sus lugares. */
export const universidadVigente = (e: EstadoAgenda) => (e.universidad && e.ofertasEleccion.includes(e.universidad) ? e.universidad : null);

/**
 * Pendientes de la fase 5: a qué universidad postularía su primera opción (si se ofrece en sus
 * lugares) y su primer paso. Sin primera opción, solo el primer paso.
 */
export function pendientesFase5(e: EstadoAgenda): PendienteFase5[] {
  const p: PendienteFase5[] = [];
  const eleccion = eleccionVigente(e);
  if (eleccion && e.ofertasEleccion.length) p.push({ tipo: "universidad", carrera_id: eleccion, ok: !!universidadVigente(e) });
  p.push({ tipo: "primer_paso", ok: !!e.primer_paso?.trim() });
  return p;
}

const ordenTarjetas = (a: TarjetaAgenda, b: TarjetaAgenda) => a.orden - b.orden || a.id.localeCompare(b.id);

/**
 * Todas las tarjetas del foco (hasta 6), por orden: las de la carrera o, si no
 * tiene, las de su familia. Las de grupo ya llegan copiadas a cada carrera.
 */
export function tarjetasDelFoco(carreraId: string, e: EstadoAgenda): TarjetaAgenda[] {
  const propias = e.tarjetas.filter((t) => t.activa && t.carrera_id === carreraId).sort(ordenTarjetas);
  if (propias.length) return propias;
  const familia = e.familiaDeCarrera[carreraId];
  if (!familia) return [];
  return e.tarjetas.filter((t) => t.activa && t.carrera_id === null && t.familia_id === familia).sort(ordenTarjetas);
}

/** Las tarjetas que la agenda pide (las 2 primeras); las demás son opcionales. */
export const tarjetasObligatorias = (carreraId: string, e: EstadoAgenda) =>
  tarjetasDelFoco(carreraId, e).slice(0, TARJETAS_OBLIGATORIAS);

/** Ejes candidatos de una familia: primero los de polo definido (no mixto), luego el resto, en el orden fijo. */
function ejesCandidatos(perfil: PerfilFamilia | undefined): Eje[] {
  const conPolo = EJES.filter((x) => {
    const v = perfil?.[x];
    return !!v && (VALORES_EJE[x] as readonly string[]).slice(0, 2).includes(v);
  });
  return [...conPolo, ...EJES.filter((x) => !conPolo.includes(x))];
}

/**
 * Eje de cada foco. Se reparte en el orden de los focos: cada uno toma el primer
 * eje de su familia con polo definido que no se haya llevado un foco anterior y,
 * si no queda, el primero libre. Así cada foco pregunta un eje que el alumno aún no
 * tiene y, al responderlo, el eje del foco no cambia (si se recalculara con las
 * respuestas, el foco nunca quedaría completo). Las notas `lugar` no responden el
 * eje `lugar`: solo cuenta una nota `eje`.
 */
export function ejesDeFocos(e: EstadoAgenda): Record<string, Eje> {
  const usados = new Set<Eje>();
  const resultado: Record<string, Eje> = {};
  for (const c of todosLosFocos(e)) {
    const familia = e.familiaDeCarrera[c];
    const eje = ejesCandidatos(familia ? e.perfiles[familia] : undefined).find((x) => !usados.has(x)) ?? EJES[0];
    usados.add(eje);
    resultado[c] = eje;
  }
  return resultado;
}

/** Eje del foco (null si la carrera no es un foco). */
export const ejeDelFoco = (carreraId: string, e: EstadoAgenda): Eje | null => ejesDeFocos(e)[carreraId] ?? null;

const notaReaccion = (e: EstadoAgenda, tarjetaId: string) =>
  activas(e, "reaccion").find((n) => n.tarjeta_id === tarjetaId);

/**
 * Pendientes de un foco: por cada tarjeta obligatoria, su reacción y su porqué;
 * luego el eje. Las tarjetas 3 a 6 no aparecen (no cuentan para avanzar ni para el progreso).
 */
export function pendientesFoco(carreraId: string, e: EstadoAgenda): PendienteFoco[] {
  const p: PendienteFoco[] = [];
  for (const t of tarjetasObligatorias(carreraId, e)) {
    const r = notaReaccion(e, t.id);
    p.push({ tipo: "reaccion", carrera_id: carreraId, tarjeta_id: t.id, ok: !!r });
    p.push({ tipo: "porque", carrera_id: carreraId, tarjeta_id: t.id, ok: !!r?.resumen?.trim() });
  }
  const eje = ejeDelFoco(carreraId, e);
  if (eje) p.push({ tipo: "eje", carrera_id: carreraId, eje, ok: tieneNota(e, "eje", (n) => n.eje === eje) });
  return p;
}

/** Progreso «n/m» de la pestaña del foco. */
export function progresoFoco(carreraId: string, e: EstadoAgenda): { hechos: number; total: number } {
  const p = pendientesFoco(carreraId, e);
  return { hechos: p.filter((x) => x.ok).length, total: p.length };
}

// ---------------------------------------------------------------------
// Siguiente pendiente y reglas de avance
// ---------------------------------------------------------------------

/** El foco en pantalla: foco_actual si sigue siendo un foco; si no, el primero. */
export function focoVigente(e: EstadoAgenda): string | null {
  const focos = focosDeFase(e);
  return e.foco_actual && focos.includes(e.foco_actual) ? e.foco_actual : (focos[0] ?? null);
}

/** Lo que la IA debe preguntar en este turno (objetivo_turno). */
export function siguientePendiente(e: EstadoAgenda): Objetivo {
  if (e.fase <= 1) {
    const p = pendientesFase1(e).find((x) => !x.ok);
    return p ? sinOk(p) : { tipo: "listo1" };
  }
  if (e.fase >= 5) {
    const p = pendientesFase5(e).find((x) => !x.ok);
    return p ? sinOk(p) : { tipo: "listo5" };
  }
  if (e.fase >= 4) {
    const p = pendientesFase4(e).find((x) => !x.ok);
    return p ? sinOk(p) : { tipo: "listo4" };
  }
  const foco = focoVigente(e);
  if (foco) {
    const p = pendientesFoco(foco, e).find((x) => !x.ok);
    if (p) return sinOk(p);
  }
  const otro = focosDeFase(e).find((c) => pendientesFoco(c, e).some((x) => !x.ok));
  if (otro) return { tipo: "otro_foco", carrera_id: otro };
  if (e.fase <= 2) return { tipo: "listo2" };
  return finalistasVigentes(e).length >= minFinalistas(e) ? { tipo: "listo3" } : { tipo: "finalistas" };
}

export type Avance = { ok: boolean; faltan: SinOk<Pendiente>[] };

/**
 * ¿Se puede salir de la fase? 1 → pasar a la 2: todos los pendientes de la fase 1.
 * 2 → pasar a la 3: además, los de los focos de la fase 2.
 * 3 → pasar a la 4: además, los de las sugeridas y las finalistas.
 * 4 → pasar a la 5: además, prioridades, primera opción, plan B y su porqué.
 * 5 → terminar: además, la universidad y el primer paso.
 * Si el alumno volvió a una fase anterior y cambió algo, también cuenta.
 */
export function puedeAvanzar(fase: 1 | 2 | 3 | 4 | 5, e: EstadoAgenda): Avance {
  const faltan: SinOk<Pendiente>[] = pendientesFase1(e).filter((x) => !x.ok).map(sinOk);
  if (fase >= 2) {
    for (const c of focosFase2(e)) faltan.push(...pendientesFoco(c, e).filter((x) => !x.ok).map(sinOk));
  }
  if (fase >= 3) faltan.push(...pendientesFase3(e).filter((x) => !x.ok).map(sinOk));
  if (fase >= 4) faltan.push(...pendientesFase4(e).filter((x) => !x.ok).map(sinOk));
  if (fase >= 5) faltan.push(...pendientesFase5(e).filter((x) => !x.ok).map(sinOk));
  return { ok: faltan.length === 0, faltan };
}
