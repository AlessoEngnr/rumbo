// Lectura del puntaje de la guía (HU10, sección 6). Solo en el servidor (usa la clave secreta).
// Va aparte de guia-puntaje.ts para que esa quede pura y se pueda usar en los tests de Node.
import { db } from '@/lib/supabase';
import { rankingFamilias, type FamiliaPesos } from '@/lib/perfil';
import { rankingFinal, type EntradaPuntaje, type NotaPuntaje, type PerfilFamilia } from '@/lib/guia-puntaje';
import { EJES, type Eje } from '@/lib/guia-tipos';
import type { Perfil } from '@/lib/test';

type FilaPerfil = { familia_id: string | null; atributo_clave: string; valor: unknown };

/** Perfil de estilo de vida de cada familia (hechos perfil_* vigentes). Lanza si falla la consulta. */
export async function leerPerfiles(): Promise<Record<string, PerfilFamilia>> {
  const { data, error } = await db
    .from('v_hechos_vigentes')
    .select('familia_id, atributo_clave, valor')
    .eq('entidad_tipo', 'familia')
    .in('atributo_clave', EJES.map((e) => `perfil_${e}`));
  if (error) throw new Error(error.message);
  const perfiles: Record<string, PerfilFamilia> = {};
  for (const h of (data ?? []) as FilaPerfil[]) {
    if (!h.familia_id || typeof h.valor !== 'string') continue;
    const eje = h.atributo_clave.slice('perfil_'.length) as Eje;
    (perfiles[h.familia_id] ??= {})[eje] = h.valor;
  }
  return perfiles;
}

/**
 * Notas que mueven el puntaje (reacciones y ejes activos), la familia de cada carrera
 * reaccionada y los perfiles de las familias (hechos perfil_* vigentes).
 * Lanza si falla alguna consulta.
 */
export async function leerEntradaPuntaje(evaluacionId: string): Promise<EntradaPuntaje> {
  const [notasRes, perfiles] = await Promise.all([
    db
      .from('nota_alumno')
      .select('tipo, tarjeta_id, carrera_id, eje, valor, activa, created_at')
      .eq('evaluacion_id', evaluacionId)
      .eq('activa', true)
      .in('tipo', ['reaccion', 'eje']),
    leerPerfiles(),
  ]);
  if (notasRes.error) throw new Error(notasRes.error.message);
  const notas = (notasRes.data ?? []) as NotaPuntaje[];

  const familiaDeCarrera: Record<string, string | null> = {};
  const carreras = [...new Set(notas.flatMap((n) => (n.tipo === 'reaccion' && n.carrera_id ? [n.carrera_id] : [])))];
  if (carreras.length) {
    const { data, error } = await db.from('carrera').select('id, familia_id').in('id', carreras);
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as { id: string; familia_id: string | null }[]) familiaDeCarrera[c.id] = c.familia_id;
  }
  return { notas, familiaDeCarrera, perfiles };
}

/** Ranking final de la evaluación: base del test (rankingFamilias) + ajuste de la guía. */
export async function rankingGuia<F extends FamiliaPesos>(evaluacionId: string, inicial: Perfil, familias: F[]) {
  return rankingFinal(rankingFamilias(inicial, familias), await leerEntradaPuntaje(evaluacionId));
}
