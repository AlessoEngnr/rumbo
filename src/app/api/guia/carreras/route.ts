import { ERROR_EVALUACION, evaluacionValida } from '@/lib/test';
import { MAX_BUSQUEDA, MIN_BUSQUEDA, type CarreraVista } from '@/lib/guia-estado';
import { buscarCarrerasGuia, respuestaError } from '@/lib/guia-servidor';

export const dynamic = 'force-dynamic';

export type RespuestaBuscarCarreras = { carreras: CarreraVista[] };

// GET /api/guia/carreras?evaluacion=<id>&q=<texto> → { carreras } (máx. 8)
// Buscador sobre todo el catálogo nacional (sin tildes ni mayúsculas), con la oferta de
// cada carrera en los lugares del alumno (vacía = «no se ofrece en tus lugares»).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('evaluacion');
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });
  const q = (params.get('q') ?? '').trim();
  if (q.length < MIN_BUSQUEDA) {
    return Response.json({ error: `Escribe al menos ${MIN_BUSQUEDA} letras para buscar una carrera.` }, { status: 400 });
  }
  if (q.length > MAX_BUSQUEDA) {
    return Response.json({ error: `La búsqueda puede tener hasta ${MAX_BUSQUEDA} caracteres.` }, { status: 400 });
  }
  try {
    const cuerpo: RespuestaBuscarCarreras = { carreras: await buscarCarrerasGuia(id, q) };
    return Response.json(cuerpo);
  } catch (e) {
    return respuestaError(e, 'GET /api/guia/carreras', 'No se pudo buscar la carrera. Intenta de nuevo.');
  }
}
