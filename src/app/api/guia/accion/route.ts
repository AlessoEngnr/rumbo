import { validarAccion } from '@/lib/guia-acciones';
import { ejecutarAccion, respuestaError } from '@/lib/guia-servidor';

export const dynamic = 'force-dynamic';

// POST /api/guia/accion { evaluacion_id, tipo, … } → EstadoGuia (src/lib/guia-estado.ts) con solo
// los mensajes nuevos de la acción. Una lectura y una escritura a Supabase (migración 0004).
// Acciones sin IA (sección 11 de docs/guia-ia.md): residencia, agregar_lugar, quitar_lugar,
// lugares_no_sabe, agregar_carrera, quitar_carrera, no_sabe_carreras, presiones,
// cambiar_foco, reaccion, editar_nota, sugerencia, ir_fase y terminar.
// Errores: 400 (datos o reglas de avance; ir_fase y terminar traen «faltan»),
// 404 (no existe) y 409 (evaluación cerrada, guía terminada, sugerencia de una pregunta anterior
// u otra pestaña guardó lo mismo a la vez). La sugerencia lleva `para`: la clave de su pregunta.
export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }
  const v = validarAccion(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  try {
    return Response.json(await ejecutarAccion(v.evaluacion_id, v.accion));
  } catch (e) {
    return respuestaError(e, 'POST /api/guia/accion', 'No se pudo guardar tu respuesta. Intenta de nuevo.');
  }
}
