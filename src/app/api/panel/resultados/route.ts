import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { ERROR_CARGA, validarFiltros } from '@/lib/panel-resultados';
import { aplicarFiltros, leerEvaluaciones, resultados } from '@/lib/panel-resultados-servidor';

export const dynamic = 'force-dynamic';

// GET /api/panel/resultados?grupo=pre|uni&institucion=publica|privada&orientacion=si|no&edad=menor18|18a20|21mas
// Todos los filtros son opcionales; un valor desconocido devuelve 400.
export async function GET(request: Request) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const v = validarFiltros(new URL(request.url).searchParams);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });

  try {
    const { evaluaciones, familias } = await leerEvaluaciones();
    return Response.json(resultados(aplicarFiltros(evaluaciones, v.filtros), familias, v.filtros));
  } catch (e) {
    console.error('GET /api/panel/resultados', e);
    return Response.json({ error: ERROR_CARGA }, { status: 500 });
  }
}
