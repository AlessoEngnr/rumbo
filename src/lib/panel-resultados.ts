// Panel del evaluador (HU13): filtros, metas y forma de las respuestas de
// GET /api/panel/resumen y GET /api/panel/resultados. Sin dependencias de servidor:
// la página usa los tipos y las etiquetas; las rutas, el validador de filtros.
// Columnas según supabase/migrations 0001 (participante, evaluacion) y 0002.
import type { Dimension, Perfil } from "@/lib/test";

export type Grupo = "pre" | "uni";
export const GRUPOS: Grupo[] = ["pre", "uni"];

/** Meta del estudio: 30 evaluaciones válidas (estado = 'completa') por grupo. */
export const META_POR_GRUPO = 30;
export const META_TOTAL = META_POR_GRUPO * GRUPOS.length;

export const GRUPO_INFO: Record<Grupo, { nombre: string; corto: string; color: string }> = {
  pre: { nombre: "Preuniversitarios", corto: "Pre", color: "var(--pre)" },
  uni: { nombre: "Universitarios (1.º–3.º ciclo)", corto: "Uni", color: "var(--uni)" },
};

// ---------------------------------------------------------------------
// Filtros (los mismos en las dos rutas)
// ---------------------------------------------------------------------

/** Valor de cada filtro en la URL → valor en participante (check de la migración 0001). */
export const FILTRO_INSTITUCION = { publica: "Pública", privada: "Privada" } as const;
export const FILTRO_ORIENTACION = { si: true, no: false } as const;
/** Rangos de edad del prototipo (participante.edad va de 14 a 40). */
export const FILTRO_EDAD = {
  menor18: { min: 14, max: 17, etiqueta: "Menores de 18" },
  "18a20": { min: 18, max: 20, etiqueta: "18 a 20" },
  "21mas": { min: 21, max: 40, etiqueta: "21 o más" },
} as const;

export type Filtros = {
  grupo?: Grupo;
  institucion?: keyof typeof FILTRO_INSTITUCION;
  orientacion?: keyof typeof FILTRO_ORIENTACION;
  edad?: keyof typeof FILTRO_EDAD;
};
export const CLAVES_FILTRO = ["grupo", "institucion", "orientacion", "edad"] as const;

const OPCIONES: Record<(typeof CLAVES_FILTRO)[number], { valores: readonly string[]; nombre: string }> = {
  grupo: { valores: GRUPOS, nombre: "grupo" },
  institucion: { valores: Object.keys(FILTRO_INSTITUCION), nombre: "tipo de institución" },
  orientacion: { valores: Object.keys(FILTRO_ORIENTACION), nombre: "orientación previa" },
  edad: { valores: Object.keys(FILTRO_EDAD), nombre: "rango de edad" },
};

/** Lee y valida los filtros de la URL. Vacío o "todos" = sin filtro. */
export function validarFiltros(params: URLSearchParams): { error: string } | { filtros: Filtros } {
  const filtros: Record<string, string> = {};
  for (const clave of CLAVES_FILTRO) {
    const todos = params.getAll(clave);
    if (todos.length > 1) return { error: `El filtro de ${OPCIONES[clave].nombre} se envió más de una vez.` };
    const valor = (todos[0] ?? "").trim();
    if (!valor || valor === "todos") continue;
    if (!OPCIONES[clave].valores.includes(valor)) {
      return { error: `El filtro de ${OPCIONES[clave].nombre} no es válido. Usa: ${OPCIONES[clave].valores.join(", ")}.` };
    }
    filtros[clave] = valor;
  }
  return { filtros: filtros as Filtros };
}

/** Para armar la URL desde la página (omite los filtros vacíos). */
export function filtrosAQuery(f: Filtros) {
  const qs = new URLSearchParams();
  for (const clave of CLAVES_FILTRO) if (f[clave]) qs.set(clave, f[clave]!);
  return qs.toString();
}

// ---------------------------------------------------------------------
// Respuestas
// ---------------------------------------------------------------------

export type Estado = "en_curso" | "completa" | "excluida";
export type ConteoGrupo = { validas: number; excluidas: number; en_curso: number };

export type SesionReciente = {
  codigo: string;
  grupo: Grupo;
  iniciada_at: string;
  estado: Estado;
  motivo_exclusion: string | null;
  sus: number | null;
  /** Familia con mejor afinidad (perfil final); null si aún no hay perfil. */
  mejor_familia: string | null;
};

/** GET /api/panel/resumen (pestaña Avance). */
export type RespuestaResumen = {
  filtros: Filtros;
  grupos: Record<Grupo, ConteoGrupo>;
  /** Las cifras de abajo se calculan solo con las evaluaciones válidas. */
  duracion_media_min: number | null;
  sus_medio: number | null;
  sus_n: number;
  propuestas: { total: number; aceptadas: number; pct: number | null };
  /** Válidas por día de cierre (hora de Lima), en orden de fecha. */
  por_dia: { fecha: string; pre: number; uni: number }[];
  ultimas: SesionReciente[];
};

export type ConteoPct = { n: number; pct: number | null };

/** GET /api/panel/resultados (pestaña Resultados vocacionales). Solo evaluaciones válidas. */
export type RespuestaResultados = {
  filtros: Filtros;
  n: number;
  n_grupo: Record<Grupo, number>;
  /** Cuántos perfiles finales vienen de fin_* y cuántos se calcularon (test + propuestas aceptadas). */
  origen_perfil: { guardado: number; calculado: number };
  /** Las 8 familias, de mayor a menor suma de % entre grupos. */
  familia_top1: { id: string; nombre: string; grupos: Record<Grupo, ConteoPct> }[];
  holland: { dimension: Dimension; grupos: Record<Grupo, number> }[];
  perfil_medio: Record<Grupo, Perfil | null>;
  /** Σ |final − test| de las 6 dimensiones, promedio por persona. */
  cambio_medio: { todos: number | null } & Record<Grupo, number | null>;
  /** Solo universitarios con carrera de familia conocida. */
  coincidencia: { n: number; top1: ConteoPct; top3: ConteoPct };
};

export const ERROR_CARGA = "No se pudieron cargar los datos del panel. Intenta de nuevo.";
