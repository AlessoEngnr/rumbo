import { db } from '@/lib/supabase';
import { filaSus, validarEncuesta, type EstadoEncuesta, type RespuestaEncuesta } from '@/lib/encuesta';
import { resultadoFinal, type FamiliaPesos, type PropuestaDelta } from '@/lib/perfil';
import { DIMENSIONES, ERROR_EVALUACION, evaluacionValida, type Perfil } from '@/lib/test';
import { ERROR_NO_EXISTE, ERROR_SESION_TERMINADA, columnaIni, errorSiNoEnCurso } from '@/lib/test-servidor';

export const dynamic = 'force-dynamic';

type Letra = 'r' | 'i' | 'a' | 's' | 'e' | 'c';
type FilaEvaluacion = Record<`ini_${Letra}`, number | null> & {
  estado: EstadoEncuesta['estado'];
  participante: { codigo: string } | { codigo: string }[] | null;
};
type FilaFamilia = { id: string; nombre: string; orden: number } & Record<`peso_${Letra}`, number | string>;

const ERROR_SIN_PERFIL = 'Aún no tienes un perfil: primero termina el mini test.';
const ERROR_INTERNO = 'No pudimos guardar tu encuesta por un problema del sistema. Intenta de nuevo.';

async function leer(id: string) {
  const { data, error } = await db
    .from('evaluacion')
    .select('estado, ini_r, ini_i, ini_a, ini_s, ini_e, ini_c, participante(codigo)')
    .eq('id', id)
    .maybeSingle<FilaEvaluacion>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const p = Array.isArray(data.participante) ? data.participante[0] : data.participante;
  const completo = DIMENSIONES.every((d) => data[columnaIni(d)] !== null);
  const inicial = completo ? (Object.fromEntries(DIMENSIONES.map((d) => [d, data[columnaIni(d)]])) as Perfil) : null;
  return { estado: data.estado, codigo: p?.codigo ?? '', inicial };
}

// GET /api/encuesta?evaluacion=<id> → EstadoEncuesta: si ya terminó y su código anónimo.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('evaluacion');
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });
  try {
    const ev = await leer(id);
    if (!ev) return Response.json({ error: ERROR_NO_EXISTE }, { status: 404 });
    const cuerpo: EstadoEncuesta = { codigo: ev.codigo, estado: ev.estado, perfil_inicial: ev.inicial !== null };
    return Response.json(cuerpo);
  } catch (e) {
    console.error('GET /api/encuesta', e);
    return Response.json({ error: 'No se pudo cargar la encuesta. Intenta de nuevo.' }, { status: 500 });
  }
}

// POST /api/encuesta { evaluacion_id, respuestas: [10 × 1–5], utilidad: 1–5 } → { codigo }
// Cierra la sesión: guarda respuesta_sus (la base calcula el puntaje) y deja en
// la evaluación el perfil final, el código Holland, el top 3, la utilidad,
// estado = 'completa' y finalizada_at. Sin transacciones en supabase-js: si la
// evaluación no se actualiza, se borra la respuesta_sus recién insertada.
export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const v = validarEncuesta(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  const { evaluacion_id: id, respuestas, utilidad } = v.datos;

  // 1. Validación contra la base
  let ev: Awaited<ReturnType<typeof leer>>;
  let propuestas: PropuestaDelta[];
  let familias: FamiliaPesos[];
  try {
    ev = await leer(id);
    if (!ev) return Response.json({ error: ERROR_NO_EXISTE }, { status: 404 });
    const cerrada = errorSiNoEnCurso(ev.estado);
    if (cerrada) return Response.json({ error: cerrada }, { status: 409 });
    if (!ev.inicial) return Response.json({ error: ERROR_SIN_PERFIL }, { status: 409 });

    const [propRes, famRes] = await Promise.all([
      db.from('propuesta_ia').select('orden, dimension, delta, aceptada').eq('evaluacion_id', id),
      db.from('familia_carrera').select('id, nombre, orden, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c'),
    ]);
    if (propRes.error) throw new Error(propRes.error.message);
    if (famRes.error) throw new Error(famRes.error.message);
    propuestas = (propRes.data ?? []) as PropuestaDelta[];
    // numeric(3,2) puede llegar como texto.
    familias = ((famRes.data ?? []) as FilaFamilia[]).map((f) => ({
      id: f.id,
      nombre: f.nombre,
      orden: f.orden,
      peso_r: Number(f.peso_r),
      peso_i: Number(f.peso_i),
      peso_a: Number(f.peso_a),
      peso_s: Number(f.peso_s),
      peso_e: Number(f.peso_e),
      peso_c: Number(f.peso_c),
    }));
    if (familias.length < 3) throw new Error(`se esperaban 8 familias y hay ${familias.length}`);
  } catch (e) {
    console.error('POST /api/encuesta · lectura', e);
    return Response.json({ error: ERROR_INTERNO }, { status: 500 });
  }

  // 2. Resultado final (si no hubo propuestas aceptadas, queda igual al test)
  const { perfil, codigo, top3 } = resultadoFinal(ev.inicial, propuestas, familias);

  // 3a. respuesta_sus: la clave primaria es evaluacion_id, así que un envío doble choca aquí.
  const { error: errS } = await db.from('respuesta_sus').insert({ evaluacion_id: id, ...filaSus(respuestas) });
  if (errS) {
    if (errS.code === '23505') return Response.json({ error: ERROR_SESION_TERMINADA }, { status: 409 });
    console.error('POST /api/encuesta · respuesta_sus', errS);
    return Response.json({ error: ERROR_INTERNO }, { status: 500 });
  }

  // 3b. Cierre de la evaluación, solo si sigue en curso.
  const { data: cerrada, error: errE } = await db
    .from('evaluacion')
    .update({
      ...Object.fromEntries(DIMENSIONES.map((d) => [`fin_${d.toLowerCase()}`, perfil[d]])),
      codigo_holland: codigo.join(''),
      top1_familia_id: top3[0].id,
      top1_pct: top3[0].afinidad,
      top2_familia_id: top3[1].id,
      top2_pct: top3[1].afinidad,
      top3_familia_id: top3[2].id,
      top3_pct: top3[2].afinidad,
      utilidad,
      estado: 'completa',
      finalizada_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('estado', 'en_curso')
    .select('id');
  if (errE || !cerrada?.length) {
    // 4. Deshacer: sin evaluación cerrada no debe quedar respuesta_sus.
    const { error: errD } = await db.from('respuesta_sus').delete().eq('evaluacion_id', id);
    if (errD) console.error('POST /api/encuesta · deshacer respuesta_sus', errD);
    if (errE) {
      console.error('POST /api/encuesta · evaluacion', errE);
      return Response.json({ error: ERROR_INTERNO }, { status: 500 });
    }
    // Otro proceso la cerró o la excluyó entre la lectura y la actualización.
    return Response.json({ error: ERROR_SESION_TERMINADA }, { status: 409 });
  }

  const respuesta: RespuestaEncuesta = { codigo: ev.codigo };
  return Response.json(respuesta, { status: 201 });
}
