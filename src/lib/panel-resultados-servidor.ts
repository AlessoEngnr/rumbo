// Lectura y agregados del panel (HU13). Solo en el servidor (usa la clave secreta).
// El perfil final sale de fin_* si está guardado completo; si no, es el del test
// (la guía v3 ya no mueve el perfil: fin_* = ini_*). El top 3 sale de top1–3 si
// están guardados (ranking final de la guía, con su ajuste); si no, del perfil final.
import { db, leerTodo } from '@/lib/supabase';
import { DIMENSIONES, type Dimension, type Perfil } from '@/lib/test';
import { codigoHolland, rankingFamilias, type FamiliaPesos, type PropuestaDelta } from '@/lib/perfil';
import {
  FILTRO_EDAD,
  FILTRO_INSTITUCION,
  FILTRO_ORIENTACION,
  GRUPOS,
  type ConteoPct,
  type Estado,
  type Filtros,
  type Grupo,
  type RespuestaResultados,
  type RespuestaResumen,
} from '@/lib/panel-resultados';

type Letra = 'r' | 'i' | 'a' | 's' | 'e' | 'c';
type Uno<T> = T | T[] | null;

type FilaEvaluacion = Record<`ini_${Letra}` | `fin_${Letra}`, number | null> &
  Record<`top${1 | 2 | 3}_familia_id`, string | null> &
  Record<`top${1 | 2 | 3}_pct`, number | null> & {
  id: string;
  estado: Estado;
  motivo_exclusion: string | null;
  iniciada_at: string;
  finalizada_at: string | null;
  participante: Uno<{
    codigo: string;
    grupo: Grupo;
    edad: number;
    tipo_institucion: 'Pública' | 'Privada';
    orientacion_previa: boolean;
    grado_ciclo: string;
    oferta: Uno<{
      carrera: Uno<{ nombre: string; familia_id: string | null }>;
      institucion: Uno<{ nombre: string }>;
    }>;
  }>;
  utilidad: number | null;
  respuesta_sus: Uno<{ puntaje: number | string } & Record<ItemSus, number>>;
  propuesta_ia: PropuestaDelta[] | null;
};

const ITEMS_SUS = ['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i10'] as const;
type ItemSus = (typeof ITEMS_SUS)[number];

type FilaFamilia = { id: string; nombre: string; orden: number } & Record<`peso_${Letra}`, number | string>;

/** Una evaluación lista para agregar. */
export type EvaluacionPanel = {
  codigo: string;
  grupo: Grupo;
  edad: number;
  tipo_institucion: 'Pública' | 'Privada';
  orientacion_previa: boolean;
  estado: Estado;
  motivo_exclusion: string | null;
  iniciada_at: string;
  finalizada_at: string | null;
  sus: number | null;
  propuestas: number;
  aceptadas: number;
  /** Familia de la carrera actual (solo universitarios; null si está pendiente). */
  familia_carrera: string | null;
  inicial: Perfil | null;
  final: Perfil | null;
  origen_final: 'guardado' | 'calculado' | null;
  /** Familias de mayor a menor: el top 3 guardado (si lo hay) y luego el resto por afinidad con el perfil final. */
  ranking: string[];
  /** Las 3 primeras familias con su afinidad (%); si están guardadas, con el ajuste de la guía. */
  top3: { id: string; afinidad: number }[];
  grado_ciclo: string;
  /** Solo universitarios. */
  universidad: string | null;
  carrera: string | null;
  /** Respuestas 1–5 de los 10 ítems del SUS (respuesta_sus.i1 … i10). */
  sus_items: number[] | null;
  utilidad: number | null;
};

// Supabase devuelve las relaciones 1 a 1 como objeto o como arreglo según el caso.
const uno = <T>(x: Uno<T>): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

function perfilDe(fila: FilaEvaluacion, prefijo: 'ini' | 'fin'): Perfil | null {
  const valores = DIMENSIONES.map((d) => fila[`${prefijo}_${d.toLowerCase() as Letra}`]);
  if (valores.some((v) => v === null)) return null;
  return Object.fromEntries(DIMENSIONES.map((d, i) => [d, valores[i]])) as Perfil;
}

const SELECT_EVALUACION = [
  'id, estado, motivo_exclusion, iniciada_at, finalizada_at, utilidad',
  'ini_r, ini_i, ini_a, ini_s, ini_e, ini_c, fin_r, fin_i, fin_a, fin_s, fin_e, fin_c',
  'top1_familia_id, top1_pct, top2_familia_id, top2_pct, top3_familia_id, top3_pct',
  'participante!inner(codigo, grupo, edad, tipo_institucion, orientacion_previa, grado_ciclo, oferta(carrera(nombre, familia_id), institucion(nombre)))',
  `respuesta_sus(puntaje, ${ITEMS_SUS.join(', ')})`,
  'propuesta_ia(orden, dimension, delta, aceptada)',
].join(', ');

/** top1–3 guardados al cerrar (POST /api/encuesta), o null si falta alguno. */
function topGuardado(fila: FilaEvaluacion): { id: string; afinidad: number }[] | null {
  const top = ([1, 2, 3] as const).map((i) => ({ id: fila[`top${i}_familia_id`], afinidad: fila[`top${i}_pct`] }));
  if (top.some((t) => t.id === null || t.afinidad === null)) return null;
  return top as { id: string; afinidad: number }[];
}

/** Lee todas las evaluaciones y las 8 familias. */
export async function leerEvaluaciones(): Promise<{ evaluaciones: EvaluacionPanel[]; familias: FamiliaPesos[] }> {
  const [filas, famRes] = await Promise.all([
    leerTodo<FilaEvaluacion>((d, h) =>
      db.from('evaluacion').select(SELECT_EVALUACION).order('id').range(d, h).overrideTypes<FilaEvaluacion[], { merge: false }>(),
    ),
    db.from('familia_carrera').select('id, nombre, orden, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c'),
  ]);
  if (famRes.error) throw new Error(famRes.error.message);
  // numeric(3,2) puede llegar como texto.
  const familias: FamiliaPesos[] = ((famRes.data ?? []) as FilaFamilia[]).map((f) => ({
    id: f.id,
    nombre: f.nombre,
    orden: f.orden,
    peso_r: Number(f.peso_r),
    peso_i: Number(f.peso_i),
    peso_a: Number(f.peso_a),
    peso_s: Number(f.peso_s),
    peso_e: Number(f.peso_e),
    peso_c: Number(f.peso_c),
  }));

  const evaluaciones: EvaluacionPanel[] = [];
  for (const f of filas) {
    const p = uno(f.participante);
    if (!p) continue;
    const propuestas = f.propuesta_ia ?? [];
    const inicial = perfilDe(f, 'ini');
    const guardado = perfilDe(f, 'fin');
    const final = guardado ?? inicial;
    const sus = uno(f.respuesta_sus);
    const oferta = uno(p.oferta);
    const carrera = uno(oferta?.carrera ?? null);
    const ranking = final ? rankingFamilias(final, familias) : [];
    const top3 = topGuardado(f) ?? ranking.slice(0, 3).map((x) => ({ id: x.id, afinidad: x.afinidad }));
    const orden = [...top3.map((x) => x.id), ...ranking.map((x) => x.id).filter((id) => !top3.some((t) => t.id === id))];
    evaluaciones.push({
      codigo: p.codigo,
      grupo: p.grupo,
      edad: p.edad,
      tipo_institucion: p.tipo_institucion,
      orientacion_previa: p.orientacion_previa,
      estado: f.estado,
      motivo_exclusion: f.motivo_exclusion,
      iniciada_at: f.iniciada_at,
      finalizada_at: f.finalizada_at,
      sus: sus ? Number(sus.puntaje) : null,
      propuestas: propuestas.length,
      aceptadas: propuestas.filter((x) => x.aceptada === true).length,
      familia_carrera: carrera?.familia_id ?? null,
      inicial,
      final,
      origen_final: guardado ? 'guardado' : final ? 'calculado' : null,
      ranking: orden,
      top3,
      grado_ciclo: p.grado_ciclo,
      universidad: uno(oferta?.institucion ?? null)?.nombre ?? null,
      carrera: carrera?.nombre ?? null,
      sus_items: sus ? ITEMS_SUS.map((k) => sus[k]) : null,
      utilidad: f.utilidad,
    });
  }
  return { evaluaciones, familias };
}

export function aplicarFiltros(evaluaciones: EvaluacionPanel[], f: Filtros) {
  const edad = f.edad ? FILTRO_EDAD[f.edad] : null;
  return evaluaciones.filter(
    (e) =>
      (!f.grupo || e.grupo === f.grupo) &&
      (!f.institucion || e.tipo_institucion === FILTRO_INSTITUCION[f.institucion]) &&
      (!f.orientacion || e.orientacion_previa === FILTRO_ORIENTACION[f.orientacion]) &&
      (!edad || (e.edad >= edad.min && e.edad <= edad.max)),
  );
}

const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const redondear = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
const pct = (n: number, total: number): ConteoPct => ({ n, pct: total ? redondear((n / total) * 100) : null });

/** Fecha "YYYY-MM-DD" en hora de Lima. */
export const fechaLima = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));

const ULTIMAS = 8;

export function resumen(todas: EvaluacionPanel[], familias: FamiliaPesos[], filtros: Filtros): RespuestaResumen {
  const validas = todas.filter((e) => e.estado === 'completa');
  const grupos = Object.fromEntries(
    GRUPOS.map((g) => {
      const del = todas.filter((e) => e.grupo === g);
      const cuenta = (s: Estado) => del.filter((e) => e.estado === s).length;
      return [g, { validas: cuenta('completa'), excluidas: cuenta('excluida'), en_curso: cuenta('en_curso') }];
    }),
  ) as RespuestaResumen['grupos'];

  const duraciones = validas
    .filter((e) => e.finalizada_at)
    .map((e) => (Date.parse(e.finalizada_at!) - Date.parse(e.iniciada_at)) / 60000);
  const sus = validas.flatMap((e) => (e.sus === null ? [] : [e.sus]));
  const total = validas.reduce((s, e) => s + e.propuestas, 0);
  const aceptadas = validas.reduce((s, e) => s + e.aceptadas, 0);

  const dias = new Map<string, { pre: number; uni: number }>();
  for (const e of validas) {
    const fecha = fechaLima(e.finalizada_at!);
    const d = dias.get(fecha) ?? { pre: 0, uni: 0 };
    d[e.grupo]++;
    dias.set(fecha, d);
  }

  const nombre = new Map(familias.map((f) => [f.id, f.nombre]));
  const ultimas = [...todas]
    .sort((a, b) => b.iniciada_at.localeCompare(a.iniciada_at))
    .slice(0, ULTIMAS)
    .map((e) => ({
      codigo: e.codigo,
      grupo: e.grupo,
      iniciada_at: e.iniciada_at,
      estado: e.estado,
      motivo_exclusion: e.motivo_exclusion,
      sus: e.sus,
      mejor_familia: e.ranking[0] ? (nombre.get(e.ranking[0]) ?? e.ranking[0]) : null,
    }));

  return {
    filtros,
    grupos,
    duracion_media_min: redondear(media(duraciones)),
    sus_medio: redondear(media(sus)),
    sus_n: sus.length,
    propuestas: { total, aceptadas, pct: total ? redondear((aceptadas / total) * 100) : null },
    por_dia: [...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, d]) => ({ fecha, ...d })),
    ultimas,
  };
}

const porGrupo = <T>(f: (g: Grupo) => T) => Object.fromEntries(GRUPOS.map((g) => [g, f(g)])) as Record<Grupo, T>;

export function resultados(todas: EvaluacionPanel[], familias: FamiliaPesos[], filtros: Filtros): RespuestaResultados {
  // Válidas con perfil final (una completa siempre tiene el test hecho).
  const d = todas.filter((e) => e.estado === 'completa' && e.final);
  const de = (g: Grupo) => d.filter((e) => e.grupo === g);

  const familia_top1 = [...familias]
    .sort((a, b) => a.orden - b.orden)
    .map((f) => ({
      id: f.id,
      nombre: f.nombre,
      grupos: porGrupo((g) => pct(de(g).filter((e) => e.ranking[0] === f.id).length, de(g).length)),
    }))
    .sort((a, b) => GRUPOS.reduce((s, g) => s + (b.grupos[g].pct ?? 0) - (a.grupos[g].pct ?? 0), 0));

  const holland = DIMENSIONES.map((dim: Dimension) => ({
    dimension: dim,
    grupos: porGrupo((g) => de(g).filter((e) => codigoHolland(e.final!)[0] === dim).length),
  }));

  const perfil_medio = porGrupo((g) => {
    const xs = de(g);
    if (!xs.length) return null;
    return Object.fromEntries(DIMENSIONES.map((k) => [k, redondear(media(xs.map((e) => e.final![k])))])) as Perfil;
  });

  const cambio = (xs: EvaluacionPanel[]) =>
    redondear(media(xs.map((e) => DIMENSIONES.reduce((s, k) => s + Math.abs(e.final![k] - e.inicial![k]), 0))));
  const conInicial = d.filter((e) => e.inicial);

  const unis = de('uni').filter((e) => e.familia_carrera);
  return {
    filtros,
    n: d.length,
    n_grupo: porGrupo((g) => de(g).length),
    origen_perfil: {
      guardado: d.filter((e) => e.origen_final === 'guardado').length,
      calculado: d.filter((e) => e.origen_final === 'calculado').length,
    },
    familia_top1,
    holland,
    perfil_medio,
    cambio_medio: { todos: cambio(conInicial), ...porGrupo((g) => cambio(conInicial.filter((e) => e.grupo === g))) },
    coincidencia: {
      n: unis.length,
      top1: pct(unis.filter((e) => e.ranking[0] === e.familia_carrera).length, unis.length),
      top3: pct(unis.filter((e) => e.ranking.slice(0, 3).includes(e.familia_carrera!)).length, unis.length),
    },
  };
}
