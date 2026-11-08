import { ERROR_EVALUACION, evaluacionValida } from '@/lib/test';
import { estadoGuia, respuestaError } from '@/lib/guia-servidor';

export const dynamic = 'force-dynamic';

// GET /api/guia/estado?evaluacion=<id> → EstadoGuia (src/lib/guia-estado.ts)
// Crea guia_sesion si no existe (con el saludo y la primera pregunta) y devuelve el
// estado completo: fase, perfil, ranking, residencia, lugares con trayecto y frecuencia,
// notas activas, carreras, presiones, focos con progreso, lienzo, pendientes, siguiente
// pendiente con sus sugerencias y los últimos 50 mensajes de cada fase. 409 si la evaluación ya
// no está en curso. Una lectura a Supabase (más una escritura la primera vez).
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('evaluacion');
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });
  try {
    return Response.json(await estadoGuia(id));
  } catch (e) {
    return respuestaError(e, 'GET /api/guia/estado', 'No se pudo cargar tu guía. Intenta de nuevo.');
  }
}
