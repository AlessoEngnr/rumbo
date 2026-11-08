import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { db } from '@/lib/supabase';
import { limpiarCacheGuia } from '@/lib/guia-servidor';
import { UUID, validarCambioCarrera, type CarreraPanel } from '@/lib/panel-catalogo';

export const dynamic = 'force-dynamic';

const COLUMNAS = 'id, nombre, familia_id, familia_fuente, duracion_anios, activo';

// PATCH /api/panel/carreras/[id] → { familia_id?, duracion_anios?, activo? }
// Las carreras vienen de SUNEDU: no se borran, se desactivan (activo = false).
export async function PATCH(request: Request, ctx: RouteContext<'/api/panel/carreras/[id]'>) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: 'La carrera no existe.' }, { status: 404 });

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const v = validarCambioCarrera(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  const { familia_id, ...resto } = v.datos;

  if (familia_id !== undefined) {
    const { data: familia, error } = await db.from('familia_carrera').select('id').eq('id', familia_id).maybeSingle();
    if (error) {
      console.error('PATCH /api/panel/carreras · familia', error);
      return Response.json({ error: 'No se pudo guardar el cambio. Intenta de nuevo.' }, { status: 500 });
    }
    if (!familia) return Response.json({ error: `La familia "${familia_id}" no existe.` }, { status: 400 });
  }

  const cambios = familia_id !== undefined ? { ...resto, familia_id, familia_fuente: 'manual' } : resto;
  const { data, error } = await db.from('carrera').update(cambios).eq('id', id).select(COLUMNAS).maybeSingle();
  if (error) {
    console.error('PATCH /api/panel/carreras', error);
    return Response.json({ error: 'No se pudo guardar el cambio. Intenta de nuevo.' }, { status: 500 });
  }
  if (!data) return Response.json({ error: 'La carrera no existe.' }, { status: 404 });
  // La guía guarda el catálogo en memoria: que vea el cambio (familia, activa) de inmediato.
  limpiarCacheGuia();
  return Response.json(data satisfies Omit<CarreraPanel, 'ofertas'>);
}
