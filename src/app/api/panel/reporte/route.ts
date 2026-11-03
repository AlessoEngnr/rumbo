import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { ERROR_CARGA, validarFiltros } from '@/lib/panel-resultados';
import { aplicarFiltros, leerEvaluaciones } from '@/lib/panel-resultados-servidor';
import { reporte } from '@/lib/panel-estadistica-servidor';

export const dynamic = 'force-dynamic';

// GET /api/panel/reporte?institucion=…&orientacion=…&edad=…
// Descriptivos, supuestos y pruebas del SUS entre grupos, χ² de la familia top 1 y
// Welch por dimensión RIASEC. El filtro de grupo se valida pero no se aplica:
// el reporte siempre compara preuniversitarios con universitarios.
export async function GET(request: Request) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const v = validarFiltros(new URL(request.url).searchParams);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  const filtros = { ...v.filtros, grupo: undefined };

  try {
    const { evaluaciones, familias } = await leerEvaluaciones();
    return Response.json(reporte(aplicarFiltros(evaluaciones, filtros), familias, filtros));
  } catch (e) {
    console.error('GET /api/panel/reporte', e);
    return Response.json({ error: ERROR_CARGA }, { status: 500 });
  }
}
