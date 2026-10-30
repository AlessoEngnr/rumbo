// Catálogo en el panel del evaluador (HU03). Reflejan las columnas y checks de
// carrera y familia_carrera (supabase/migrations 0001 y 0002). Sin dependencias
// de servidor: la página usa los tipos y límites; las rutas API, los validadores.

export const DURACION_MIN = 1;
export const DURACION_MAX = 8;
export const FICHA_MAX = 2000; // caracteres por campo de la ficha
/** Valor del filtro de departamento que muestra todas las carreras, con o sin oferta. */
export const TODOS_LOS_DEPARTAMENTOS = "TODOS";

export type FamiliaFuente = "regla" | "cine" | "manual" | "pendiente";

export type CarreraPanel = {
  id: string;
  nombre: string;
  familia_id: string | null;
  familia_fuente: FamiliaFuente;
  duracion_anios: number;
  activo: boolean;
  /** Ofertas activas en universidades licenciadas del departamento filtrado (o de todo el país). */
  ofertas: number;
};

export type RespuestaCarreras = {
  departamento: string;
  departamentos: string[];
  carreras: CarreraPanel[];
};

export const CAMPOS_FICHA = ["que_se_hace", "cursos_tipicos", "donde_se_trabaja"] as const;
export type CampoFicha = (typeof CAMPOS_FICHA)[number];

export const ETIQUETA_FICHA: Record<CampoFicha, string> = {
  que_se_hace: "Qué se hace",
  cursos_tipicos: "Cursos típicos",
  donde_se_trabaja: "Dónde se trabaja",
};

export const DIMENSIONES = ["r", "i", "a", "s", "e", "c"] as const;

export type FamiliaPanel = {
  id: string;
  nombre: string;
  descripcion: string;
  peso_r: number;
  peso_i: number;
  peso_a: number;
  peso_s: number;
  peso_e: number;
  peso_c: number;
  que_se_hace: string | null;
  cursos_tipicos: string | null;
  donde_se_trabaja: string | null;
  orden: number;
  /** Carreras activas asignadas a la familia (todo el país). */
  carreras_activas: number;
};

export type CambioCarrera = { familia_id?: string; duracion_anios?: number; activo?: boolean };
export type CambioFamilia = Partial<Record<CampoFicha, string>>;

type Resultado<T> = { error: string } | { datos: T };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Texto en minúsculas y sin tildes, para buscar. */
export function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es").trim();
}

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

const CAMPOS_CARRERA = ["familia_id", "duracion_anios", "activo"];

/** PATCH /api/panel/carreras/[id]. La existencia de la familia la comprueba la ruta. */
export function validarCambioCarrera(cuerpo: unknown): Resultado<CambioCarrera> {
  if (!esObjeto(cuerpo)) return { error: "La solicitud no es válida." };
  const extra = Object.keys(cuerpo).filter((k) => !CAMPOS_CARRERA.includes(k));
  if (extra.length) {
    return { error: `Desde el panel solo se cambian la familia, la duración y el estado (no "${extra.join('", "')}").` };
  }

  const datos: CambioCarrera = {};
  if ("familia_id" in cuerpo) {
    if (typeof cuerpo.familia_id !== "string" || !cuerpo.familia_id.trim()) return { error: "Elige una familia para la carrera." };
    datos.familia_id = cuerpo.familia_id.trim();
  }
  if ("duracion_anios" in cuerpo) {
    const d = cuerpo.duracion_anios;
    if (typeof d !== "number" || !Number.isInteger(d) || d < DURACION_MIN || d > DURACION_MAX) {
      return { error: `La duración debe ser un número entero de años entre ${DURACION_MIN} y ${DURACION_MAX}.` };
    }
    datos.duracion_anios = d;
  }
  if ("activo" in cuerpo) {
    if (typeof cuerpo.activo !== "boolean") return { error: "El estado debe ser activo o inactivo." };
    datos.activo = cuerpo.activo;
  }
  if (!Object.keys(datos).length) return { error: "No hay cambios para guardar." };
  return { datos };
}

/**
 * PATCH /api/panel/familias/[id]. Los pesos RIASEC no se editan aquí, y enlace_ponte
 * tampoco: es el mismo enlace genérico en las 8 familias (ver PONTE_EN_CARRERA_URL).
 */
export function validarCambioFamilia(cuerpo: unknown): Resultado<CambioFamilia> {
  if (!esObjeto(cuerpo)) return { error: "La solicitud no es válida." };
  const claves = Object.keys(cuerpo);
  if (claves.some((k) => k.startsWith("peso_"))) {
    return { error: "Los pesos RIASEC no se editan desde el panel." };
  }
  const extra = claves.filter((k) => !(CAMPOS_FICHA as readonly string[]).includes(k));
  if (extra.length) return { error: `Desde el panel solo se edita la ficha (no "${extra.join('", "')}").` };

  const datos: CambioFamilia = {};
  for (const campo of CAMPOS_FICHA) {
    if (!(campo in cuerpo)) continue;
    const v = cuerpo[campo];
    if (typeof v !== "string" || !v.trim()) return { error: `Escribe el texto de "${ETIQUETA_FICHA[campo]}".` };
    if (v.trim().length > FICHA_MAX) {
      return { error: `"${ETIQUETA_FICHA[campo]}" no puede pasar de ${FICHA_MAX} caracteres.` };
    }
    datos[campo] = v.trim();
  }
  if (!Object.keys(datos).length) return { error: "No hay cambios para guardar." };
  return { datos };
}
