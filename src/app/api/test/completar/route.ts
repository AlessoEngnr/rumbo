import { db } from '@/lib/supabase';
import { DIMENSIONES, ERROR_EVALUACION, TOTAL_ITEMS, calcularPerfil, evaluacionValida, type RespuestaItem } from '@/lib/test';
import { ERROR_NO_EN_CURSO, ERROR_NO_EXISTE, columnaIni, leerEvaluacion, leerItems } from '@/lib/test-servidor';

export const dynamic = 'force-dynamic';

// POST /api/test/completar { evaluacion_id } → { perfil: { R, I, A, S, E, C } }
// Calcula el perfil inicial con las 30 respuestas y lo guarda en ini_r … ini_c.
// Si ya estaba calculado, devuelve el mismo sin recalcular.
export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const id = (cuerpo as { evaluacion_id?: unknown } | null)?.evaluacion_id;
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });

  try {
    const evaluacion = await leerEvaluacion(id);
    if (!evaluacion) return Response.json({ error: ERROR_NO_EXISTE }, { status: 404 });
    if (evaluacion.perfil) return Response.json({ perfil: evaluacion.perfil });
    if (evaluacion.estado !== 'en_curso') return Response.json({ error: ERROR_NO_EN_CURSO }, { status: 409 });

    const [items, { data, error }] = await Promise.all([
      leerItems(),
      db.from('respuesta_test').select('item_numero, valor').eq('evaluacion_id', id),
    ]);
    if (error) throw new Error(error.message);
    const respuestas = (data ?? []) as RespuestaItem[];
    if (respuestas.length < TOTAL_ITEMS) {
      const faltan = TOTAL_ITEMS - respuestas.length;
      return Response.json(
        { error: `Faltan ${faltan} ${faltan === 1 ? 'actividad' : 'actividades'} por responder antes de terminar el test.` },
        { status: 400 },
      );
    }

    const perfil = calcularPerfil(items, respuestas);
    const { error: errU } = await db
      .from('evaluacion')
      .update(Object.fromEntries(DIMENSIONES.map((d) => [columnaIni(d), perfil[d]])))
      .eq('id', id)
      .eq('estado', 'en_curso');
    if (errU) throw new Error(errU.message);
    return Response.json({ perfil });
  } catch (e) {
    console.error('POST /api/test/completar', e);
    return Response.json({ error: 'No se pudo calcular tu perfil. Intenta de nuevo.' }, { status: 500 });
  }
}
