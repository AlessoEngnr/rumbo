// Consultas del mini test que solo corren en el servidor (usan la clave secreta).
import { db } from '@/lib/supabase';
import { DIMENSIONES, type ItemTest, type Perfil } from '@/lib/test';

const COLUMNAS_PERFIL = 'ini_r, ini_i, ini_a, ini_s, ini_e, ini_c';
type FilaPerfil = Record<'ini_r' | 'ini_i' | 'ini_a' | 'ini_s' | 'ini_e' | 'ini_c', number | null>;

export const columnaIni = (d: (typeof DIMENSIONES)[number]) => `ini_${d.toLowerCase()}` as keyof FilaPerfil;

export type EvaluacionTest = { estado: 'en_curso' | 'completa' | 'excluida'; perfil: Perfil | null };

/** Estado y perfil inicial de la evaluación; null si no existe. Lanza si falla la consulta. */
export async function leerEvaluacion(id: string): Promise<EvaluacionTest | null> {
  const { data, error } = await db
    .from('evaluacion')
    .select(`estado, ${COLUMNAS_PERFIL}`)
    .eq('id', id)
    .maybeSingle<FilaPerfil & { estado: EvaluacionTest['estado'] }>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const completo = DIMENSIONES.every((d) => data[columnaIni(d)] !== null);
  const perfil = completo
    ? (Object.fromEntries(DIMENSIONES.map((d) => [d, data[columnaIni(d)]])) as Perfil)
    : null;
  return { estado: data.estado, perfil };
}

export async function leerItems(): Promise<ItemTest[]> {
  const { data, error } = await db.from('item_test').select('numero, dimension, texto').order('numero');
  if (error) throw new Error(error.message);
  return (data ?? []) as ItemTest[];
}

export const ERROR_NO_EXISTE = 'No encontramos tu evaluación. Vuelve a registrarte desde el inicio.';
export const ERROR_NO_EN_CURSO = 'Tu evaluación ya no está en curso; no se pueden guardar más respuestas.';
/** 409 de toda ruta que cambie la evaluación (test, respuestas, guía, encuesta) cuando ya está completa. */
export const ERROR_SESION_TERMINADA = 'Ya terminaste tu sesión; tus respuestas y tu resultado ya no se pueden cambiar.';
/** Mensaje de 409 según el estado; null si la evaluación sigue en curso. */
export const errorSiNoEnCurso = (estado: EvaluacionTest['estado']) =>
  estado === 'en_curso' ? null : estado === 'completa' ? ERROR_SESION_TERMINADA : ERROR_NO_EN_CURSO;
export const ERROR_YA_COMPLETADO = 'Ya completaste el test; tus respuestas no se pueden cambiar.';
