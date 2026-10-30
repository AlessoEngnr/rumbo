import { db, leerTodo } from '@/lib/supabase';
import { agruparCatalogo, DEPARTAMENTO_POR_DEFECTO, type Catalogo, type FilaCatalogo } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';

const COLUMNAS =
  'oferta_id, carrera_id, carrera, denominacion, institucion_codigo, institucion, siglas, gestion, modalidad, horario, provincia, distrito';

// GET /api/catalogo?departamento=LA LIBERTAD
export async function GET(request: Request) {
  const departamento = (new URL(request.url).searchParams.get('departamento') ?? DEPARTAMENTO_POR_DEFECTO)
    .trim()
    .toLocaleUpperCase('es');

  try {
    const [deps, filas] = await Promise.all([
      leerTodo<{ departamento: string }>((d, h) =>
        db.from('v_catalogo').select('departamento').order('oferta_id').range(d, h),
      ),
      leerTodo<FilaCatalogo>((d, h) =>
        db.from('v_catalogo').select(COLUMNAS).eq('departamento', departamento).order('oferta_id').range(d, h),
      ),
    ]);

    const departamentos = [...new Set(deps.map((r) => r.departamento))].sort((a, b) => a.localeCompare(b, 'es'));
    if (!departamentos.includes(departamento)) {
      return Response.json({ error: `No hay universidades registradas en el departamento "${departamento}".` }, { status: 400 });
    }

    const cuerpo: Catalogo = { departamento, departamentos, universidades: agruparCatalogo(filas) };
    return Response.json(cuerpo);
  } catch (e) {
    console.error('GET /api/catalogo', e);
    return Response.json({ error: 'No se pudo cargar el catálogo. Intenta de nuevo.' }, { status: 500 });
  }
}
