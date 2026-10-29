import { db } from '@/lib/supabase';
import { tipoSegunGestion, validarRegistro, type RespuestaRegistro } from '@/lib/registro';

export const dynamic = 'force-dynamic';

const ERROR_INTERNO = 'No pudimos registrarte por un problema del sistema. Intenta de nuevo.';

// POST /api/participantes → crea el participante (el trigger pone el código) y su evaluación en curso.
export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: 'La solicitud no es válida.' }, { status: 400 });
  }

  const v = validarRegistro(cuerpo);
  if ('error' in v) return Response.json({ error: v.error }, { status: 400 });
  const d = v.datos;

  // Universitarios: la oferta debe existir en el catálogo y estar en el departamento elegido;
  // el tipo de institución sale de la gestión de la universidad.
  let tipoInstitucion = d.tipo_institucion;
  if (d.grupo === 'uni') {
    const { data: oferta, error } = await db
      .from('v_catalogo')
      .select('oferta_id, departamento, gestion')
      .eq('oferta_id', d.oferta_id!)
      .maybeSingle();
    if (error) {
      console.error('POST /api/participantes · oferta', error);
      return Response.json({ error: ERROR_INTERNO }, { status: 500 });
    }
    if (!oferta || oferta.departamento !== d.departamento) {
      return Response.json(
        { error: 'La carrera y sede elegidas no están en el catálogo. Vuelve a elegir tu universidad, carrera y sede.' },
        { status: 400 },
      );
    }
    const segunUniversidad = tipoSegunGestion(oferta.gestion);
    if (tipoInstitucion && tipoInstitucion !== segunUniversidad) {
      return Response.json(
        { error: `Tu universidad figura como ${segunUniversidad.toLowerCase()} en SUNEDU; no coincide con el tipo enviado.` },
        { status: 400 },
      );
    }
    tipoInstitucion = segunUniversidad;
  }
  if (!tipoInstitucion) {
    return Response.json({ error: 'Indica si tu institución es pública o privada.' }, { status: 400 });
  }

  const { data: participante, error: errP } = await db
    .from('participante')
    .insert({
      grupo: d.grupo,
      edad: d.edad,
      grado_ciclo: d.grado_ciclo,
      tipo_institucion: tipoInstitucion,
      orientacion_previa: d.orientacion_previa,
      consentimiento: d.consentimiento,
      carrera_actual_oferta_id: d.oferta_id,
      // Preuniversitarios: no se pregunta; queda el valor por defecto de la tabla.
      ...(d.departamento ? { departamento: d.departamento } : {}),
    })
    .select('id, codigo')
    .single();
  if (errP || !participante) {
    console.error('POST /api/participantes · participante', errP);
    return Response.json({ error: ERROR_INTERNO }, { status: 500 });
  }

  const { data: evaluacion, error: errE } = await db
    .from('evaluacion')
    .insert({ participante_id: participante.id, estado: 'en_curso' })
    .select('id')
    .single();
  if (errE || !evaluacion) {
    console.error('POST /api/participantes · evaluacion', errE);
    // Sin transacción en supabase-js: se deshace el participante para no dejarlo sin evaluación.
    await db.from('participante').delete().eq('id', participante.id);
    return Response.json({ error: ERROR_INTERNO }, { status: 500 });
  }

  const respuesta: RespuestaRegistro = {
    codigo: participante.codigo,
    participanteId: participante.id,
    evaluacionId: evaluacion.id,
  };
  return Response.json(respuesta, { status: 201 });
}
