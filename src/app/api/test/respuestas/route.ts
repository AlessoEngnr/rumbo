import type { NextRequest } from 'next/server';
import { db } from '@/lib/supabase';
import { ERROR_EVALUACION, evaluacionValida, validarRespuesta, type EstadoTest, type RespuestaItem } from '@/lib/test';
import { ERROR_NO_EXISTE, ERROR_YA_COMPLETADO, errorSiNoEnCurso, leerEvaluacion } from '@/lib/test-servidor';

export const dynamic = 'force-dynamic';

// GET /api/test/respuestas?evaluacion=<id> → { respuestas, perfil, estado } para retomar el test.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('evaluacion');
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });

  try {
    const evaluacion = await leerEvaluacion(id);
    if (!evaluacion) return Response.json({ error: ERROR_NO_EXISTE }, { status: 404 });

    const { data, error } = await db
      .from('respuesta_test')
      .select('item_numero, valor')
      .eq('evaluacion_id', id)
      .order('item_numero');
    if (error) throw new Error(error.message);

    const estado: EstadoTest = {
      respuestas: (data ?? []) as RespuestaItem[],
      perfil: evaluacion.perfil,
      estado: evaluacion.estado,
    };
    return Response.json(estado);
  } catch (e) {
    console.error('GET /api/test/respuestas', e);
    return Response.json({ error: 'No se pudieron cargar tus respuestas. Intenta de nuevo.' }, { status: 500 });
  }
}

// PUT /api/test/respuestas { evaluacion_id, item_numero, valor } → guarda o cambia una respuesta.
export async function PUT(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const v = validarRespuesta(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  const d = v.datos;

  try {
    const evaluacion = await leerEvaluacion(d.evaluacion_id);
    if (!evaluacion) return Response.json({ error: ERROR_NO_EXISTE }, { status: 404 });
    const cerrada = errorSiNoEnCurso(evaluacion.estado);
    if (cerrada) return Response.json({ error: cerrada }, { status: 409 });
    // Con el perfil ya calculado, cambiar una respuesta lo dejaría desfasado.
    if (evaluacion.perfil) return Response.json({ error: ERROR_YA_COMPLETADO }, { status: 409 });

    const { error } = await db
      .from('respuesta_test')
      .upsert(
        { ...d, respondida_at: new Date().toISOString() },
        { onConflict: 'evaluacion_id,item_numero' },
      );
    if (error) throw new Error(error.message);
    return Response.json({ item_numero: d.item_numero, valor: d.valor });
  } catch (e) {
    console.error('PUT /api/test/respuestas', e);
    return Response.json({ error: 'No se pudo guardar tu respuesta. Intenta de nuevo.' }, { status: 500 });
  }
}
