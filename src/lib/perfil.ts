// Cálculo del perfil (HU08) y de las familias sugeridas (HU09). Funciones puras,
// sin dependencias de servidor: las usan GET /api/perfil, la pantalla del
// participante y, más adelante, el panel. Columnas según supabase/migrations
// 0001 (evaluacion, familia_carrera, propuesta_ia) y 0002 (v_catalogo).
import { DIMENSIONES, type Dimension, type Perfil } from "@/lib/test";

/** Nombre de cada dimensión y las palabras con que se arma el nombre del perfil (prototipo v2). */
export const DIMENSION_INFO: Record<Dimension, { nombre: string; clase: string; adjetivo: string }> = {
  R: { nombre: "Realista", clase: "Constructor", adjetivo: "práctico" },
  I: { nombre: "Investigador", clase: "Investigador", adjetivo: "analítico" },
  A: { nombre: "Artístico", clase: "Creador", adjetivo: "creativo" },
  S: { nombre: "Social", clase: "Mentor", adjetivo: "social" },
  E: { nombre: "Emprendedor", clase: "Líder", adjetivo: "emprendedor" },
  C: { nombre: "Convencional", clase: "Organizador", adjetivo: "organizado" },
};

/** Tope de la guía: el perfil no se aleja más de ±20 del test en ninguna dimensión. */
export const TOPE_GUIA = 20;

/** Lo que el cálculo necesita de una fila de propuesta_ia. */
export type PropuestaDelta = { orden: number; dimension: Dimension; delta: number; aceptada: boolean | null };

/** Fila de familia_carrera (pesos ya convertidos a number). */
export type FamiliaPesos = {
  id: string;
  nombre: string;
  orden: number;
  peso_r: number;
  peso_i: number;
  peso_a: number;
  peso_s: number;
  peso_e: number;
  peso_c: number;
};

const limitar = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/**
 * Perfil actual = perfil inicial + deltas de las propuestas aceptadas, en orden.
 * Cada dimensión queda entre 0 y 100 y a no más de ±TOPE_GUIA del test.
 */
export function perfilActual(inicial: Perfil, propuestas: PropuestaDelta[]): Perfil {
  const actual = { ...inicial };
  for (const p of [...propuestas].sort((a, b) => a.orden - b.orden)) {
    if (p.aceptada !== true) continue;
    const d = p.dimension;
    actual[d] = limitar(actual[d] + p.delta, Math.max(0, inicial[d] - TOPE_GUIA), Math.min(100, inicial[d] + TOPE_GUIA));
  }
  return actual;
}

/** Las 3 dimensiones más altas; los empates se resuelven en el orden R, I, A, S, E, C. */
export function codigoHolland(perfil: Perfil): [Dimension, Dimension, Dimension] {
  const orden = [...DIMENSIONES].sort((a, b) => perfil[b] - perfil[a] || DIMENSIONES.indexOf(a) - DIMENSIONES.indexOf(b));
  return [orden[0], orden[1], orden[2]];
}

/** "Investigador social": clase de la 1.ª letra + adjetivo de la 2.ª. */
export function nombrePerfil(codigo: readonly Dimension[]) {
  return `${DIMENSION_INFO[codigo[0]].clase} ${DIMENSION_INFO[codigo[1]].adjetivo}`;
}

const pesoDe = (f: FamiliaPesos, d: Dimension) => f[`peso_${d.toLowerCase()}` as keyof FamiliaPesos] as number;

/** Afinidad = Σ peso × puntaje, redondeada (0–100, porque los pesos suman 1). */
export function afinidadFamilia(perfil: Perfil, familia: FamiliaPesos) {
  return Math.round(DIMENSIONES.reduce((s, d) => s + pesoDe(familia, d) * perfil[d], 0));
}

/** Las familias ordenadas por afinidad (mayor primero); los empates, por familia_carrera.orden. */
export function rankingFamilias<F extends FamiliaPesos>(perfil: Perfil, familias: F[]): (F & { afinidad: number })[] {
  return familias
    .map((f) => ({ ...f, afinidad: afinidadFamilia(perfil, f) }))
    .sort((a, b) => b.afinidad - a.afinidad || a.orden - b.orden || a.id.localeCompare(b.id));
}

/**
 * Resultado al cerrar la sesión (HU12): perfil final (test + propuestas
 * aceptadas; sin propuestas queda igual al test), código Holland y top 3 de
 * familias con su afinidad. Es lo que se guarda en fin_*, codigo_holland y top1/2/3.
 */
export function resultadoFinal(inicial: Perfil, propuestas: PropuestaDelta[], familias: FamiliaPesos[]) {
  const perfil = perfilActual(inicial, propuestas);
  const top3 = rankingFamilias(perfil, familias)
    .slice(0, 3)
    .map((f) => ({ id: f.id, afinidad: f.afinidad }));
  return { perfil, codigo: codigoHolland(perfil), top3 };
}

export type Coincidencia = "top1" | "top3" | "fuera";

/** Puesto (1 a n) de una familia en el ranking y si cae en el top 1, top 3 o fuera. */
export function puestoFamilia(ranking: { id: string }[], familiaId: string): { puesto: number; coincidencia: Coincidencia } | null {
  const i = ranking.findIndex((f) => f.id === familiaId);
  if (i === -1) return null;
  return { puesto: i + 1, coincidencia: i === 0 ? "top1" : i < 3 ? "top3" : "fuera" };
}

// ---------------------------------------------------------------------
// Carreras con oferta (v_catalogo) agrupadas por familia
// ---------------------------------------------------------------------

/** Columnas de v_catalogo que usa el perfil. */
export type FilaOfertaPerfil = {
  carrera_id: string;
  carrera: string;
  familia_id: string;
  duracion_anios: number;
  institucion_codigo: string;
  institucion: string;
  siglas: string | null;
  enlace_oficial: string | null;
  web: string | null;
};

export type UniversidadCarrera = { codigo: string; nombre: string; siglas: string | null; enlace: string | null };
export type CarreraSugerida = { id: string; nombre: string; duracion_anios: number; universidades: UniversidadCarrera[] };

/**
 * Agrupa las ofertas por familia → carrera → universidad. El enlace de cada
 * universidad es el enlace oficial de la carrera o, si no tiene, su web.
 * Carreras con más universidades primero; luego por nombre.
 */
export function agruparCarreras(filas: FilaOfertaPerfil[]): Record<string, CarreraSugerida[]> {
  const porFamilia = new Map<string, Map<string, { c: CarreraSugerida; unis: Map<string, UniversidadCarrera> }>>();
  for (const f of filas) {
    const carreras = porFamilia.get(f.familia_id) ?? new Map();
    porFamilia.set(f.familia_id, carreras);
    let e = carreras.get(f.carrera_id);
    if (!e) {
      e = { c: { id: f.carrera_id, nombre: f.carrera, duracion_anios: f.duracion_anios, universidades: [] }, unis: new Map() };
      carreras.set(f.carrera_id, e);
    }
    const u = e.unis.get(f.institucion_codigo);
    if (!u) {
      e.unis.set(f.institucion_codigo, {
        codigo: f.institucion_codigo,
        nombre: f.institucion,
        siglas: f.siglas,
        enlace: f.enlace_oficial || f.web || null,
      });
    } else if (f.enlace_oficial && u.enlace === (f.web || null)) {
      // La primera sede no tenía enlace oficial y esta sí: se prefiere a la web.
      u.enlace = f.enlace_oficial;
    }
  }

  const etiqueta = (u: UniversidadCarrera) => u.siglas || u.nombre;
  const resultado: Record<string, CarreraSugerida[]> = {};
  for (const [familia, carreras] of porFamilia) {
    resultado[familia] = [...carreras.values()]
      .map(({ c, unis }) => ({ ...c, universidades: [...unis.values()].sort((a, b) => etiqueta(a).localeCompare(etiqueta(b), "es")) }))
      .sort((a, b) => b.universidades.length - a.universidades.length || a.nombre.localeCompare(b.nombre, "es"));
  }
  return resultado;
}

// ---------------------------------------------------------------------
// Respuesta de GET /api/perfil?evaluacion=<id>
// ---------------------------------------------------------------------

export type FamiliaSugerida = {
  id: string;
  nombre: string;
  descripcion: string;
  afinidad: number;
  ficha: { que_se_hace: string | null; cursos_tipicos: string | null; donde_se_trabaja: string | null };
};

export type PropuestaHistorial = {
  orden: number;
  dimension: Dimension;
  valor_antes: number;
  valor_despues: number;
  cita: string | null;
  aceptada: boolean | null;
};

export type ContrasteCarrera = {
  carrera: string;
  universidad: string;
  familia: { id: string; nombre: string; puesto: number; coincidencia: Coincidencia } | null;
};

export type RespuestaPerfil = {
  /** evaluacion.estado: con "completa" la sesión terminó y el perfil es el guardado (fin_*). */
  estado: "en_curso" | "completa" | "excluida";
  grupo: "pre" | "uni";
  departamento: string;
  inicial: Perfil;
  actual: Perfil;
  codigo: [Dimension, Dimension, Dimension];
  nombre: string;
  /** Las 8 familias, de mayor a menor afinidad. */
  familias: FamiliaSugerida[];
  /** Carreras con oferta en el departamento, para cada una de las 3 primeras familias. */
  carreras: Record<string, CarreraSugerida[]>;
  /** Solo universitarios. */
  contraste: ContrasteCarrera | null;
  historial: PropuestaHistorial[];
};

/** Error 409: indica a qué paso volver. */
export type ErrorPerfil = { error: string; paso: "registro" | "test" };
