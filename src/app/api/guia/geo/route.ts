import { leerGeo, respuestaError } from '@/lib/guia-servidor';

export const dynamic = 'force-dynamic';

export type RespuestaGeo = {
  departamentos: { codigo: string; nombre: string; capital: string; provincias: { codigo: string; nombre: string; capital: string }[] }[];
};

// GET /api/guia/geo → los 25 departamentos (por nombre), cada uno con sus provincias
// (por nombre), para los selects de residencia y lugares. No depende del participante.
export async function GET() {
  try {
    const geo = await leerGeo();
    const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, 'es');
    const cuerpo: RespuestaGeo = {
      departamentos: [...geo.departamentos].sort(porNombre).map((d) => ({
        codigo: d.codigo,
        nombre: d.nombre,
        capital: d.capital,
        provincias: geo.provincias
          .filter((p) => p.departamento_codigo === d.codigo)
          .map((p) => ({ codigo: p.codigo, nombre: p.nombre, capital: p.capital }))
          .sort(porNombre),
      })),
    };
    return Response.json(cuerpo);
  } catch (e) {
    return respuestaError(e, 'GET /api/guia/geo', 'No se pudieron cargar los departamentos. Intenta de nuevo.');
  }
}
