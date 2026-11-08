import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { db } from '@/lib/supabase';
import { limpiarCacheGuia } from '@/lib/guia-servidor';
import { validarCambioFamilia } from '@/lib/panel-catalogo';
import { COLUMNAS_FAMILIA, aFamiliaPanel, type FilaFamilia } from '@/lib/panel-familias';

export const dynamic = 'force-dynamic';

// PATCH /api/panel/familias/[id] → { que_se_hace?, cursos_tipicos?, donde_se_trabaja? }
// Solo la ficha: los pesos RIASEC se muestran pero no se editan aquí.
export async function PATCH(request: Request, ctx: RouteContext<'/api/panel/familias/[id]'>) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const { id } = await ctx.params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const v = validarCambioFamilia(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });

  const { data, error } = await db
    .from('familia_carrera')
    .update(v.datos)
    .eq('id', id)
    .select(COLUMNAS_FAMILIA)
    .maybeSingle<FilaFamilia>();
  if (error) {
    console.error('PATCH /api/panel/familias', error);
    return Response.json({ error: 'No se pudo guardar la ficha. Intenta de nuevo.' }, { status: 500 });
  }
  if (!data) return Response.json({ error: 'La familia no existe.' }, { status: 404 });
  // La guía guarda las familias en memoria: que vea la ficha nueva de inmediato.
  limpiarCacheGuia();

  const { count, error: errC } = await db
    .from('carrera')
    .select('id', { count: 'exact', head: true })
    .eq('familia_id', id)
    .eq('activo', true);
  if (errC) console.error('PATCH /api/panel/familias · conteo', errC);
  return Response.json(aFamiliaPanel(data, count ?? 0));
}
