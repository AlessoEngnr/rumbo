import { NO_AUTORIZADO, haySesion } from '@/lib/panel-sesion';
import { db, leerTodo } from '@/lib/supabase';
import { DEPARTAMENTO_POR_DEFECTO } from '@/lib/catalogo';
import {
  normalizar,
  TODOS_LOS_DEPARTAMENTOS,
  type CarreraPanel,
  type RespuestaCarreras,
} from '@/lib/panel-catalogo';

export const dynamic = 'force-dynamic';

type FilaOferta = { carrera_id: string; departamento: string };

// GET /api/panel/carreras?departamento=LA LIBERTAD&q=sistemas
// Incluye las carreras inactivas (para poder reactivarlas). Con departamento=TODOS
// salen todas, también las que no tienen oferta.
export async function GET(request: Request) {
  if (!(await haySesion())) return NO_AUTORIZADO();
  const params = new URL(request.url).searchParams;
  const departamento = (params.get('departamento') ?? DEPARTAMENTO_POR_DEFECTO).trim().toLocaleUpperCase('es');
  const q = normalizar(params.get('q') ?? '');
  if (q.length > 100) return Response.json({ error: 'La búsqueda es demasiado larga.' }, { status: 400 });

  try {
    const [ofertas, filas] = await Promise.all([
      // Mismos criterios que v_catalogo, salvo carrera.activo.
      leerTodo<FilaOferta>((d, h) =>
        db
          .from('oferta')
          .select('carrera_id, departamento, institucion!inner(codigo)')
          .eq('activo', true)
          .eq('institucion.activo', true)
          .eq('institucion.licenciada', true)
          .order('id')
          .range(d, h),
      ),
      leerTodo<Omit<CarreraPanel, 'ofertas'>>((d, h) =>
        db
          .from('carrera')
          .select('id, nombre, familia_id, familia_fuente, duracion_anios, activo')
          .order('id')
          .range(d, h),
      ),
    ]);

    const departamentos = [...new Set(ofertas.map((o) => o.departamento))].sort((a, b) => a.localeCompare(b, 'es'));
    const todos = departamento === TODOS_LOS_DEPARTAMENTOS;
    if (!todos && !departamentos.includes(departamento)) {
      return Response.json({ error: `No hay universidades registradas en el departamento "${departamento}".` }, { status: 400 });
    }

    const conteo = new Map<string, number>();
    for (const o of ofertas) {
      if (todos || o.departamento === departamento) conteo.set(o.carrera_id, (conteo.get(o.carrera_id) ?? 0) + 1);
    }

    const carreras: CarreraPanel[] = filas
      .filter((c) => (todos || conteo.has(c.id)) && (!q || normalizar(c.nombre).includes(q)))
      .map((c) => ({ ...c, ofertas: conteo.get(c.id) ?? 0 }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

    const cuerpo: RespuestaCarreras = { departamento, departamentos, carreras };
    return Response.json(cuerpo);
  } catch (e) {
    console.error('GET /api/panel/carreras', e);
    return Response.json({ error: 'No se pudieron cargar las carreras. Intenta de nuevo.' }, { status: 500 });
  }
}
