import { leerItems } from '@/lib/test-servidor';
import { TOTAL_ITEMS } from '@/lib/test';

export const dynamic = 'force-dynamic';

// GET /api/test/items → { items: [{ numero, dimension, texto }] } en orden (1 a 30).
export async function GET() {
  try {
    const items = await leerItems();
    if (items.length !== TOTAL_ITEMS) {
      console.error(`GET /api/test/items · se esperaban ${TOTAL_ITEMS} ítems y hay ${items.length}`);
      return Response.json({ error: 'El test no está disponible por ahora. Avisa al equipo de Rumbo.' }, { status: 500 });
    }
    return Response.json({ items });
  } catch (e) {
    console.error('GET /api/test/items', e);
    return Response.json({ error: 'No se pudieron cargar las actividades. Intenta de nuevo.' }, { status: 500 });
  }
}
