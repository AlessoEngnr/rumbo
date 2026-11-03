import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { ERROR_CARGA, validarFiltros } from '@/lib/panel-resultados';
import { aplicarFiltros, fechaLima, leerEvaluaciones } from '@/lib/panel-resultados-servidor';
import { csv } from '@/lib/panel-estadistica-servidor';

export const dynamic = 'force-dynamic';

// GET /api/panel/exportar?formato=csv&grupo=…&institucion=…&orientacion=…&edad=… (HU15)
// Descarga rumbo_AAAA-MM-DD.csv (fecha de Lima): una fila por evaluación válida.
export async function GET(request: Request) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const params = new URL(request.url).searchParams;
  if (params.get('formato') !== 'csv') {
    return Response.json({ error: 'Formato no válido. Por ahora solo se exporta formato=csv.' }, { status: 400 });
  }
  const v = validarFiltros(params);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });

  try {
    const { evaluaciones } = await leerEvaluaciones();
    const nombre = `rumbo_${fechaLima(new Date().toISOString())}.csv`;
    return new Response(csv(aplicarFiltros(evaluaciones, v.filtros)), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nombre}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('GET /api/panel/exportar', e);
    return Response.json({ error: ERROR_CARGA }, { status: 500 });
  }
}
