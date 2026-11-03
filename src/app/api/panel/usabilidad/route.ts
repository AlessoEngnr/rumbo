import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { ERROR_CARGA, validarFiltros } from '@/lib/panel-resultados';
import { aplicarFiltros, leerEvaluaciones } from '@/lib/panel-resultados-servidor';
import { usabilidad } from '@/lib/panel-estadistica-servidor';

export const dynamic = 'force-dynamic';

// GET /api/panel/usabilidad?grupo=…&institucion=…&orientacion=…&edad=… (mismos filtros que /resumen)
// SUS por grupo de las evaluaciones válidas: descriptivos, puntos, histograma, ítems y utilidad.
export async function GET(request: Request) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const v = validarFiltros(new URL(request.url).searchParams);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });

  try {
    const { evaluaciones } = await leerEvaluaciones();
    return Response.json(usabilidad(aplicarFiltros(evaluaciones, v.filtros), v.filtros));
  } catch (e) {
    console.error('GET /api/panel/usabilidad', e);
    return Response.json({ error: ERROR_CARGA }, { status: 500 });
  }
}
