import { listarFamilias, fichaCompleta } from '@/lib/familias';
export const dynamic = 'force-dynamic';

// GET /api/familias → las 8 familias con su ficha (HU06)
export async function GET() {
  try {
    const data = await listarFamilias();
    return Response.json({
      ok: true,
      total: data.length,
      completas: data.filter(fichaCompleta).length,
      data,
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Error desconocido';
    return Response.json({ ok: false, error }, { status: 500 });
  }
}
