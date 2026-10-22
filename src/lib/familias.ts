import { db } from '@/lib/supabase';

// Ficha de una familia de carreras (tabla familia_carrera · HU06)
export type Familia = {
  id: string;
  nombre: string;
  descripcion: string;
  que_se_hace: string | null;
  cursos_tipicos: string | null;
  donde_se_trabaja: string | null;
  enlace_ponte: string | null;
  orden: number;
};

const COLUMNAS =
  'id, nombre, descripcion, que_se_hace, cursos_tipicos, donde_se_trabaja, enlace_ponte, orden';

/** Las 8 familias, ordenadas, con su ficha. Solo se usa en el servidor. */
export async function listarFamilias(): Promise<Familia[]> {
  const { data, error } = await db
    .from('familia_carrera')
    .select(COLUMNAS)
    .order('orden');
  if (error) throw new Error(`No se pudieron leer las familias: ${error.message}`);
  return (data ?? []) as Familia[];
}

/** Una ficha está completa si tiene los tres textos (el enlace puede faltar). */
export function fichaCompleta(f: Familia): boolean {
  return Boolean(f.que_se_hace?.trim() && f.cursos_tipicos?.trim() && f.donde_se_trabaja?.trim());
}

/** Solo se aceptan enlaces http(s); cualquier otra cosa se ignora. */
export function enlaceValido(url: string | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

/**
 * Base de conocimiento de la guía con IA (HU10): las fichas convertidas en un
 * bloque de texto para incluirlo en el prompt de Gemini, de modo que la guía
 * responda solo con la información oficial de las familias.
 */
export function baseConocimientoGuia(familias: Familia[]): string {
  return familias
    .filter(fichaCompleta)
    .map((f) =>
      [
        `FAMILIA ${f.id.toUpperCase()}: ${f.nombre}`,
        `Qué se hace: ${f.que_se_hace}`,
        `Cursos típicos: ${f.cursos_tipicos}`,
        `Dónde se trabaja: ${f.donde_se_trabaja}`,
      ].join('\n'),
    )
    .join('\n\n');
}