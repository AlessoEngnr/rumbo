import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { db, leerTodo } from '@/lib/supabase';
import { COLUMNAS_FAMILIA, aFamiliaPanel, type FilaFamilia } from '@/lib/panel-familias';

export const dynamic = 'force-dynamic';

// GET /api/panel/familias → las 8 familias con su ficha, pesos RIASEC y carreras activas.
export async function GET() {
  if (!(await haySesion())) return NO_AUTORIZADO();
  try {
    const [familias, carreras] = await Promise.all([
      leerTodo<FilaFamilia>((d, h) => db.from('familia_carrera').select(COLUMNAS_FAMILIA).order('orden').order('id').range(d, h)),
      leerTodo<{ familia_id: string }>((d, h) =>
        db.from('carrera').select('familia_id').eq('activo', true).not('familia_id', 'is', null).order('id').range(d, h),
      ),
    ]);
    const conteo = new Map<string, number>();
    for (const c of carreras) conteo.set(c.familia_id, (conteo.get(c.familia_id) ?? 0) + 1);
    return Response.json(familias.map((f) => aFamiliaPanel(f, conteo.get(f.id) ?? 0)));
  } catch (e) {
    console.error('GET /api/panel/familias', e);
    return Response.json({ error: 'No se pudieron cargar las familias. Intenta de nuevo.' }, { status: 500 });
  }
}
