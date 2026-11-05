import { db, leerTodo } from '@/lib/supabase';
import { DEPARTAMENTO_POR_DEFECTO } from '@/lib/catalogo';
import { DIMENSIONES, ERROR_EVALUACION, evaluacionValida, type Dimension, type Perfil } from '@/lib/test';
import { columnaIni } from '@/lib/test-servidor';
import {
  agruparCarreras,
  codigoHolland,
  nombrePerfil,
  puestoFamilia,
  type ContrasteCarrera,
  type ErrorPerfil,
  type FilaOfertaPerfil,
  type RespuestaPerfil,
} from '@/lib/perfil';
import { rankingGuia } from '@/lib/guia-puntaje-servidor';

export const dynamic = 'force-dynamic';

type FilaEvaluacion = Record<`${'ini' | 'fin'}_${'r' | 'i' | 'a' | 's' | 'e' | 'c'}`, number | null> & {
  estado: RespuestaPerfil['estado'];
  participante: { grupo: 'pre' | 'uni'; departamento: string | null; carrera_actual_oferta_id: string | null } | null;
};

type FilaFamilia = {
  id: string;
  nombre: string;
  descripcion: string;
  orden: number;
  que_se_hace: string | null;
  cursos_tipicos: string | null;
  donde_se_trabaja: string | null;
} & Record<`peso_${'r' | 'i' | 'a' | 's' | 'e' | 'c'}`, number | string>;

type FilaPropuesta = {
  orden: number;
  dimension: Dimension;
  delta: number;
  valor_antes: number;
  valor_despues: number;
  cita: string | null;
  aceptada: boolean | null;
};

type FilaOfertaActual = {
  carrera: { nombre: string; familia_id: string | null } | null;
  institucion: { nombre: string; siglas: string | null } | null;
};

const conflicto = (cuerpo: ErrorPerfil) => Response.json(cuerpo, { status: 409 });

// GET /api/perfil?evaluacion=<id> → RespuestaPerfil
// Perfil del test (la guía ya no lo mueve), código Holland, las 8 familias con el
// ranking final de la guía (afinidad = base + ajuste, sección 6 de docs/guia-ia.md),
// carreras de las 3 primeras con oferta en el departamento del participante,
// contraste con la carrera actual (universitarios) e historial de propuestas
// antiguas (propuesta_ia ya no se usa). Con la sesión completa (HU12) el perfil es
// el guardado en fin_* y la pantalla queda en solo lectura.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('evaluacion');
  if (!evaluacionValida(id)) return Response.json({ error: ERROR_EVALUACION }, { status: 400 });

  try {
    const { data: ev, error: errE } = await db
      .from('evaluacion')
      .select(
        'estado, ini_r, ini_i, ini_a, ini_s, ini_e, ini_c, fin_r, fin_i, fin_a, fin_s, fin_e, fin_c, participante(grupo, departamento, carrera_actual_oferta_id)',
      )
      .eq('id', id)
      .maybeSingle<FilaEvaluacion>();
    if (errE) throw new Error(errE.message);
    if (!ev || !ev.participante) {
      return conflicto({ error: 'No encontramos tu evaluación. Vuelve a registrarte desde el inicio.', paso: 'registro' });
    }
    if (DIMENSIONES.some((d) => ev[columnaIni(d)] === null)) {
      return conflicto({ error: 'Aún no tienes un perfil: primero termina el mini test.', paso: 'test' });
    }
    const inicial = Object.fromEntries(DIMENSIONES.map((d) => [d, ev[columnaIni(d)]])) as Perfil;
    const participante = ev.participante;
    const departamento = (participante.departamento || DEPARTAMENTO_POR_DEFECTO).toLocaleUpperCase('es');

    const [famRes, propRes, ofertaRes] = await Promise.all([
      db
        .from('familia_carrera')
        .select('id, nombre, descripcion, orden, que_se_hace, cursos_tipicos, donde_se_trabaja, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c'),
      db
        .from('propuesta_ia')
        .select('orden, dimension, delta, valor_antes, valor_despues, cita, aceptada')
        .eq('evaluacion_id', id)
        .order('orden'),
      participante.grupo === 'uni' && participante.carrera_actual_oferta_id
        ? db
            .from('oferta')
            .select('carrera(nombre, familia_id), institucion(nombre, siglas)')
            .eq('id', participante.carrera_actual_oferta_id)
            .maybeSingle<FilaOfertaActual>()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (famRes.error) throw new Error(famRes.error.message);
    if (propRes.error) throw new Error(propRes.error.message);
    if (ofertaRes.error) throw new Error(ofertaRes.error.message);

    // numeric(3,2) puede llegar como texto: se pasa a number.
    const familias = ((famRes.data ?? []) as FilaFamilia[]).map((f) => ({
      ...f,
      peso_r: Number(f.peso_r),
      peso_i: Number(f.peso_i),
      peso_a: Number(f.peso_a),
      peso_s: Number(f.peso_s),
      peso_e: Number(f.peso_e),
      peso_c: Number(f.peso_c),
    }));
    const propuestas = (propRes.data ?? []) as FilaPropuesta[];

    const fin = (d: Dimension) => ev[`fin_${d.toLowerCase() as Lowercase<Dimension>}`];
    const guardado = DIMENSIONES.every((d) => fin(d) !== null)
      ? (Object.fromEntries(DIMENSIONES.map((d) => [d, fin(d)])) as Perfil)
      : null;
    // fin_* = ini_* en las sesiones nuevas; las antiguas pudieron guardar otro perfil y se respeta.
    const actual = ev.estado === 'completa' && guardado ? guardado : inicial;
    const codigo = codigoHolland(actual);
    const ranking = await rankingGuia(id, actual, familias);
    const top3 = ranking.slice(0, 3).map((f) => f.id);

    const filas = await leerTodo<FilaOfertaPerfil>((d, h) =>
      db
        .from('v_catalogo')
        .select('carrera_id, carrera, familia_id, duracion_anios, institucion_codigo, institucion, siglas, enlace_oficial, web')
        .eq('departamento', departamento)
        .in('familia_id', top3)
        .order('oferta_id')
        .range(d, h),
    );
    const agrupadas = agruparCarreras(filas);

    let contraste: ContrasteCarrera | null = null;
    const oferta = ofertaRes.data as FilaOfertaActual | null;
    if (oferta?.carrera) {
      const fam = oferta.carrera.familia_id ? ranking.find((f) => f.id === oferta.carrera!.familia_id) : undefined;
      const puesto = fam ? puestoFamilia(ranking, fam.id) : null;
      contraste = {
        carrera: oferta.carrera.nombre,
        universidad: oferta.institucion?.siglas || oferta.institucion?.nombre || '',
        familia: fam && puesto ? { id: fam.id, nombre: fam.nombre, ...puesto } : null,
      };
    }

    const cuerpo: RespuestaPerfil = {
      estado: ev.estado,
      grupo: participante.grupo,
      departamento,
      inicial,
      actual,
      codigo,
      nombre: nombrePerfil(codigo),
      familias: ranking.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        descripcion: f.descripcion,
        afinidad: f.final,
        ficha: { que_se_hace: f.que_se_hace, cursos_tipicos: f.cursos_tipicos, donde_se_trabaja: f.donde_se_trabaja },
      })),
      carreras: Object.fromEntries(top3.map((f) => [f, agrupadas[f] ?? []])),
      contraste,
      historial: propuestas.map((p) => ({
        orden: p.orden,
        dimension: p.dimension,
        valor_antes: p.valor_antes,
        valor_despues: p.valor_despues,
        cita: p.cita,
        aceptada: p.aceptada,
      })),
    };
    return Response.json(cuerpo);
  } catch (e) {
    console.error('GET /api/perfil', e);
    return Response.json({ error: 'No se pudo cargar tu perfil. Intenta de nuevo.' }, { status: 500 });
  }
}
