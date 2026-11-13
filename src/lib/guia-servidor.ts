// Motor de la guía sin IA (HU10, secciones 3, 4, 8, 11 y 12 de docs/guia-ia.md).
// Solo en el servidor (usa la clave secreta). Lee la base, arma EstadoAgenda y le pide
// a guia-agenda.ts qué falta, a guia-puntaje.ts el ranking, a guia-lugares.ts las frases
// de lejanía y a guia-textos.ts las preguntas y sugerencias. Aquí no se decide nada que
// ya decidan esos módulos.
import { db, leerTodo } from '@/lib/supabase';
import { codigoHolland, nombrePerfil, rankingFamilias, type FamiliaPesos } from '@/lib/perfil';
import { rankingFinal, type NotaPuntaje } from '@/lib/guia-puntaje';
import { leerPerfiles } from '@/lib/guia-puntaje-servidor';
import {
  candidatasFinalistas,
  ejeDelFoco,
  eleccionVigente,
  finalistasVigentes,
  focosDeFase,
  focosFase2,
  focosFase3,
  focoVigente,
  lugaresDeBusqueda,
  MAX_FINALISTAS,
  minFinalistas,
  pendientesFase1,
  pendientesFase3,
  pendientesFase4,
  pendientesFase5,
  pendientesFoco,
  planBVigente,
  todosLosFocos,
  universidadVigente,
  pideLejania,
  progresoFoco,
  puedeAvanzar,
  siguientePendiente,
  tarjetasDelFoco,
  TARJETAS_OBLIGATORIAS,
  type Avance,
  type EstadoAgenda,
  type Objetivo,
  type Pendiente,
} from '@/lib/guia-agenda';
import { frecuenciaVisitas, horasTexto, mismaCiudad, NOTA_OSM, type Trayecto } from '@/lib/guia-lugares';
import {
  ETIQUETA_PRESION,
  ETIQUETA_REACCION,
  NOMBRE_EJE,
  SUGERENCIA_VENCIDA,
  claveObjetivo,
  elegirSugerencia,
  etiquetaPendiente,
  inicioFase2,
  lista,
  preguntaDe,
  saludoInicial,
  sugerenciasDe,
  type ContextoTextos,
  type DatoTexto,
} from '@/lib/guia-textos';
import {
  buscarCarreras,
  carrerasDeFamilia,
  ofertaEnLugares,
  type AvanceVista,
  type CarreraCatalogoGuia,
  type CarreraVista,
  type DatoClave,
  type EstadoGuia,
  type CandidataVista,
  type FamiliaFase1,
  type FilaBalanzaVista,
  type LienzoFase2,
  type LienzoFase3,
  type LienzoFase4,
  type LienzoFase5,
  type OfertaPlanVista,
  type OpcionPlan,
  type MensajeVista,
  type NotaVista,
  type PendienteVista,
  type TarjetaVista,
  type TrayectoVista,
} from '@/lib/guia-estado';
import type { Accion } from '@/lib/guia-acciones';
import { iaConfigurada, llamarGemini, type Turno } from '@/lib/gemini';
import {
  ESQUEMA_SUGERIR,
  ESQUEMA_TURNO,
  MENSAJE_BIENESTAR,
  notaEsperada,
  SISTEMA_SUGERIR,
  sistemaTurno,
  validarSugerencias,
  validarTurno,
  type NotaIa,
  type PermisosTurno,
  type SalidaTurno,
} from '@/lib/guia-ia';
import { candidatasSugerencia, sugerirPorRegla, type Candidata } from '@/lib/guia-sugerir';
import { nombreUniversidad, pasosDelPlan, type PasoPlan } from '@/lib/guia-plan';
import {
  coincidencias,
  DETALLE_CRITERIO,
  mejoresPorCriterio,
  NOMBRE_CRITERIO,
  puntajeGusto,
  valorNumerico,
  type ValoresCarrera,
} from '@/lib/guia-balanza';
import {
  CRITERIOS,
  MAX_CARRERAS_EN_MENTE,
  MAX_LUGARES,
  VALORES_EJE,
  VALORES_LUGAR,
  VALORES_REACCION,
  type CarreraSugerida,
  type Eje,
  type FilaGuiaSesion,
  type FilaOfertaPorDepartamento,
  type RolMensaje,
  type ValorReaccion,
} from '@/lib/guia-tipos';
import { DIMENSIONES, type Perfil } from '@/lib/test';
import { ERROR_NO_EXISTE, columnaIni, errorSiNoEnCurso } from '@/lib/test-servidor';

// ---------------------------------------------------------------------
// Errores con código HTTP
// ---------------------------------------------------------------------
export class ErrorGuia extends Error {
  constructor(
    public status: 400 | 404 | 409,
    mensaje: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(mensaje);
  }
}

/** Respuesta JSON para un error de la guía; los inesperados van como 500 con el mensaje dado. */
export function respuestaError(e: unknown, ruta: string, mensaje500: string) {
  if (e instanceof ErrorGuia) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
  console.error(ruta, e);
  return Response.json({ error: mensaje500 }, { status: 500 });
}

export const ERROR_SIN_PERFIL = 'Aún no tienes un perfil: primero termina el mini test.';
export const ERROR_GUIA_TERMINADA = 'Ya terminaste la guía; tus respuestas quedaron guardadas. Sigue con la encuesta.';
export const DESTINO_ENCUESTA = '/participar/encuesta';

const falla = (que: string, error: { message: string } | null) => {
  if (error) throw new Error(`${que}: ${error.message}`);
};
const unicos = <T>(xs: T[]) => [...new Set(xs)];
const LOTE = 100;
const lotes = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / LOTE) }, (_, i) => xs.slice(i * LOTE, (i + 1) * LOTE));

// ---------------------------------------------------------------------
// Datos que casi no cambian: en memoria del servidor por 5 min
// ---------------------------------------------------------------------
// Familias, perfiles, geografía, trayectos, oferta por departamento, tarjetas y hechos vigentes
// cambian solo cuando el equipo importa datos o edita el panel. Una carga nueva se ve a más
// tardar en TTL; las rutas del panel llaman a limpiarCacheGuia() al editar familias o carreras.
const TTL = 5 * 60 * 1000;
// En globalThis: si Next carga este módulo más de una vez (rutas en paquetes distintos),
// limpiarCacheGuia() vacía todas las copias.
const registro = globalThis as typeof globalThis & { __rumboCachesGuia?: (() => void)[] };
const caches = (registro.__rumboCachesGuia ??= []);
function enMemoria<T>(cargar: () => Promise<T>): () => Promise<T> {
  let cache: { at: number; valor: Promise<T> } | null = null;
  caches.push(() => {
    cache = null;
  });
  return () => {
    if (cache && Date.now() - cache.at < TTL) return cache.valor;
    const valor = cargar();
    const esta = { at: Date.now(), valor };
    cache = esta;
    // Si falla, la próxima llamada vuelve a intentar.
    valor.catch(() => {
      if (cache === esta) cache = null;
    });
    return valor;
  };
}

/** Vacía la caché de la guía (el panel la llama al editar familias o carreras). */
export function limpiarCacheGuia() {
  for (const limpiar of caches) limpiar();
}

/** Lee una tabla grande con todas sus páginas a la vez (no una tras otra). */
async function leerEnParalelo<T>(tabla: string, columnas: string, orden: string): Promise<T[]> {
  const { count, error } = await db.from(tabla).select('*', { count: 'exact', head: true });
  falla(tabla, error);
  const paginas = Math.max(1, Math.ceil((count ?? 0) / 1000));
  const partes = await Promise.all(
    Array.from({ length: paginas }, (_, i) => db.from(tabla).select(columnas).order(orden).range(i * 1000, i * 1000 + 999)),
  );
  return partes.flatMap((r) => {
    falla(tabla, r.error);
    return (r.data ?? []) as T[];
  });
}

export type Geo = {
  departamentos: { codigo: string; nombre: string; capital: string }[];
  provincias: { codigo: string; departamento_codigo: string; nombre: string; capital: string }[];
  depPorCodigo: Map<string, { codigo: string; nombre: string; capital: string }>;
  provPorCodigo: Map<string, { codigo: string; departamento_codigo: string; nombre: string; capital: string }>;
  /** Código INEI → nombre en el catálogo ('13' → 'LA LIBERTAD'). */
  nombreCatalogo: Map<string, string>;
};

export const leerGeo = enMemoria<Geo>(async () => {
  const [d, p, c] = await Promise.all([
    db.from('ubigeo_departamento').select('codigo, nombre, capital').order('codigo'),
    db.from('ubigeo_provincia').select('codigo, departamento_codigo, nombre, capital').order('codigo'),
    db.from('departamento_catalogo').select('nombre_catalogo, departamento_codigo'),
  ]);
  falla('ubigeo_departamento', d.error);
  falla('ubigeo_provincia', p.error);
  falla('departamento_catalogo', c.error);
  const departamentos = (d.data ?? []) as Geo['departamentos'];
  const provincias = (p.data ?? []) as Geo['provincias'];
  return {
    departamentos,
    provincias,
    depPorCodigo: new Map(departamentos.map((x) => [x.codigo, x])),
    provPorCodigo: new Map(provincias.map((x) => [x.codigo, x])),
    nombreCatalogo: new Map(
      ((c.data ?? []) as { nombre_catalogo: string; departamento_codigo: string }[]).map((x) => [x.departamento_codigo, x.nombre_catalogo]),
    ),
  };
});

export type CatalogoGuia = { lista: CarreraCatalogoGuia[]; porId: Map<string, CarreraCatalogoGuia>; familiaDe: Record<string, string | null> };

/** Catálogo nacional agrupado por carrera, desde v_oferta_por_departamento. */
export const leerCatalogo = enMemoria<CatalogoGuia>(async () => {
  type Fila = Pick<FilaOfertaPorDepartamento, 'carrera_id' | 'carrera' | 'familia_id' | 'departamento_codigo' | 'universidades'>;
  const filas = await leerTodo<Fila>((desde, hasta) =>
    db
      .from('v_oferta_por_departamento')
      .select('carrera_id, carrera, familia_id, departamento_codigo, universidades')
      .order('carrera_id')
      .order('departamento_catalogo')
      .range(desde, hasta),
  );
  const porId = new Map<string, CarreraCatalogoGuia>();
  for (const f of filas) {
    let c = porId.get(f.carrera_id);
    if (!c) porId.set(f.carrera_id, (c = { id: f.carrera_id, nombre: f.carrera, familia_id: f.familia_id, oferta: {} }));
    if (f.departamento_codigo) c.oferta[f.departamento_codigo] = (c.oferta[f.departamento_codigo] ?? 0) + Number(f.universidades);
  }
  const lista = [...porId.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { lista, porId, familiaDe: Object.fromEntries(lista.map((c) => [c.id, c.familia_id])) };
});

type FamiliaGuia = FamiliaPesos & {
  descripcion: string;
  que_se_hace: string | null;
  cursos_tipicos: string | null;
  donde_se_trabaja: string | null;
};
type Letra = 'r' | 'i' | 'a' | 's' | 'e' | 'c';

/** Fase 5: universidades donde se ofrece cada carrera (v_catalogo), por carrera. */
type FilaOfertaCatalogo = {
  oferta_id: string;
  carrera_id: string;
  institucion: string;
  siglas: string | null;
  gestion: 'publica' | 'privada';
  web: string | null;
  enlace_oficial: string | null;
  modalidad: string | null;
  departamento: string;
};
const leerOfertasCatalogo = enMemoria<Map<string, FilaOfertaCatalogo[]>>(async () => {
  const filas = await leerEnParalelo<FilaOfertaCatalogo>(
    'v_catalogo',
    'oferta_id, carrera_id, institucion, siglas, gestion, web, enlace_oficial, modalidad, departamento',
    'oferta_id',
  );
  const porCarrera = new Map<string, FilaOfertaCatalogo[]>();
  for (const f of filas) porCarrera.set(f.carrera_id, [...(porCarrera.get(f.carrera_id) ?? []), f]);
  return porCarrera;
});

const leerFamilias = enMemoria<FamiliaGuia[]>(async () => {
  const { data, error } = await db
    .from('familia_carrera')
    .select('id, nombre, descripcion, orden, que_se_hace, cursos_tipicos, donde_se_trabaja, peso_r, peso_i, peso_a, peso_s, peso_e, peso_c');
  falla('familia_carrera', error);
  // numeric(3,2) puede llegar como texto.
  return ((data ?? []) as (FamiliaGuia & Record<`peso_${Letra}`, number | string>)[]).map((f) => ({
    ...f,
    peso_r: Number(f.peso_r),
    peso_i: Number(f.peso_i),
    peso_a: Number(f.peso_a),
    peso_s: Number(f.peso_s),
    peso_e: Number(f.peso_e),
    peso_c: Number(f.peso_c),
  }));
});

const leerPerfilesGuia = enMemoria(leerPerfiles);

/** Trayectos de cada provincia a cada departamento: «provincia|departamento» → trayecto. */
const leerTrayectos = enMemoria<Map<string, Trayecto>>(async () => {
  const filas = await leerEnParalelo<Trayecto>('trayecto', 'origen_provincia, destino_departamento, km, horas, sin_ruta', 'origen_provincia');
  return new Map(
    filas.map((t) => [
      `${t.origen_provincia}|${t.destino_departamento}`,
      // numeric llega como número o como texto según el driver: se normaliza.
      { ...t, km: t.km == null ? null : Number(t.km), horas: t.horas == null ? null : Number(t.horas) },
    ]),
  );
});

type FilaTarjeta = {
  id: string;
  familia_id: string;
  carrera_id: string | null;
  tipo: 'duro' | 'engancha';
  titulo: string;
  texto: string;
  eje: Eje | null;
  hechos: string[];
  orden: number;
  activa: boolean;
};
const COLUMNAS_TARJETA = 'id, familia_id, carrera_id, tipo, titulo, texto, eje, hechos, orden, activa';

/** Tarjetas activas de todas las carreras y familias. */
const leerTarjetas = enMemoria<FilaTarjeta[]>(() =>
  leerTodo<FilaTarjeta>((desde, hasta) => db.from('tarjeta_realidad').select(COLUMNAS_TARJETA).eq('activa', true).order('id').range(desde, hasta)),
);

type FilaHecho = {
  id: string;
  atributo_clave: string;
  valor: unknown;
  texto_corto: string;
  url: string | null;
  fuente_nombre: string;
};
type HechosGuia = {
  /** id → hecho vigente (para las fuentes de las tarjetas). */
  porId: Map<string, FilaHecho>;
  /** carrera_id → servicio_post_egreso e ingreso_egresados vigentes. */
  deCarrera: Map<string, FilaHecho[]>;
  /** duracion_anios de las ofertas visibles, con su carrera y su departamento del catálogo. */
  duraciones: HechoDeOferta[];
  /** Todos los hechos de oferta (duración, pensión y admisión) con su carrera y departamento. */
  deOferta: HechoDeOferta[];
};
type HechoDeOferta = { hecho: FilaHecho; oferta_id: string; carrera_id: string; departamento: string };
/** Atributos de oferta que usa la guía (fase 2: duración; fase 4: además pensión y admisión). */
const ATRIBUTOS_OFERTA = new Set(['duracion_anios', 'pension_ciclo', 'modalidades_admision']);

/** Hechos vigentes que usa la guía (v_hechos_vigentes) y la oferta de cada duración (v_catalogo). */
const leerHechos = enMemoria<HechosGuia>(async () => {
  type Fila = FilaHecho & { carrera_id: string | null; oferta_id: string | null };
  const hechos = await leerTodo<Fila>((desde, hasta) =>
    db
      .from('v_hechos_vigentes')
      .select('id, atributo_clave, valor, texto_corto, url, fuente_nombre, carrera_id, oferta_id')
      .order('id')
      .range(desde, hasta),
  );
  const conOferta = hechos.filter((h) => ATRIBUTOS_OFERTA.has(h.atributo_clave) && h.oferta_id);
  const ofertas = new Map<string, { carrera_id: string; departamento: string }>();
  const partes = await Promise.all(
    lotes(unicos(conOferta.map((h) => h.oferta_id!))).map((l) => db.from('v_catalogo').select('oferta_id, carrera_id, departamento').in('oferta_id', l)),
  );
  for (const r of partes) {
    falla('v_catalogo', r.error);
    for (const o of (r.data ?? []) as { oferta_id: string; carrera_id: string; departamento: string }[]) ofertas.set(o.oferta_id, o);
  }
  const sinEntidad = ({ carrera_id, oferta_id, ...h }: Fila): FilaHecho => {
    void carrera_id;
    void oferta_id;
    return h;
  };
  const deCarrera = new Map<string, FilaHecho[]>();
  for (const h of hechos) {
    if (!h.carrera_id || (h.atributo_clave !== 'servicio_post_egreso' && h.atributo_clave !== 'ingreso_egresados')) continue;
    deCarrera.set(h.carrera_id, [...(deCarrera.get(h.carrera_id) ?? []), sinEntidad(h)]);
  }
  const deOferta: HechoDeOferta[] = conOferta.flatMap((h) => {
    const o = ofertas.get(h.oferta_id!);
    return o ? [{ hecho: sinEntidad(h), oferta_id: h.oferta_id!, carrera_id: o.carrera_id, departamento: o.departamento }] : [];
  });
  return {
    porId: new Map(hechos.map((h) => [h.id, sinEntidad(h)])),
    deCarrera,
    duraciones: deOferta.filter((d) => d.hecho.atributo_clave === 'duracion_anios'),
    deOferta,
  };
});

// ---------------------------------------------------------------------
// Lo que se lee del alumno: una sola llamada a guia_contexto (migración 0004)
// ---------------------------------------------------------------------
type FilaNota = NotaVista & { activa: boolean; reemplaza_a: string | null };

type Evaluacion = {
  estado: 'en_curso' | 'completa' | 'excluida';
  grupo: 'pre' | 'uni';
  inicial: Perfil;
  carreraActual: { nombre: string; familia_id: string | null } | null;
};

/** Mensajes que devuelve GET /api/guia/estado: los últimos de cada fase. */
export const MENSAJES_INICIALES = 50;

type RespuestaContexto = {
  evaluacion: (Record<`ini_${Letra}`, number | null> & { estado: Evaluacion['estado'] }) | null;
  participante: { grupo: 'pre' | 'uni'; carrera_actual: { nombre: string; familia_id: string | null } | null } | null;
  sesion: FilaGuiaSesion | null;
  notas: FilaNota[];
  carreras: { id: string; nombre: string; familia_id: string | null }[];
  tarjetas_reaccionadas: FilaTarjeta[];
  mensajes: MensajeVista[];
};

/** Lo leído en una llamada: el alumno (guia_contexto) y lo que está en memoria. */
type Base = {
  id: string;
  ev: Evaluacion;
  sesion: FilaGuiaSesion | null;
  notas: FilaNota[];
  mensajes: MensajeVista[];
  /** Carreras en mente con su nombre y familia (aunque ya no estén en el catálogo visible). */
  carrerasMente: RespuestaContexto['carreras'];
  /** Tarjetas con reacción activa, también las desactivadas. */
  tarjetasReaccionadas: FilaTarjeta[];
  familias: FamiliaGuia[];
  geo: Geo;
  cat: CatalogoGuia;
  perfiles: Awaited<ReturnType<typeof leerPerfiles>>;
  trayectos: Map<string, Trayecto>;
  tarjetas: FilaTarjeta[];
  hechos: HechosGuia;
  ofertas: Map<string, FilaOfertaCatalogo[]>;
};

/**
 * Lee la evaluación, la sesión, las notas activas y (si mensajes > 0) los últimos mensajes de
 * cada fase en una llamada, en paralelo con la caché. 404 si no existe, 409 si no hay perfil.
 * No revisa el estado (exigirEnCurso).
 */
async function leerBase(id: string, mensajes: number): Promise<Base> {
  const [rpc, familias, geo, cat, perfiles, trayectos, tarjetas, hechos, ofertas] = await Promise.all([
    db.rpc('guia_contexto', { p_evaluacion: id, p_mensajes: mensajes }),
    leerFamilias(),
    leerGeo(),
    leerCatalogo(),
    leerPerfilesGuia(),
    leerTrayectos(),
    leerTarjetas(),
    leerHechos(),
    leerOfertasCatalogo(),
  ]);
  falla('guia_contexto', rpc.error);
  const r = rpc.data as RespuestaContexto;
  // Sin la migración 0005, la fase 3 no puede guardar sus sugeridas ni la balanza: mejor un error claro.
  if (r.sesion && !('sugeridas' in r.sesion)) {
    throw new Error('Falta aplicar supabase/migrations/0005_guia_fase3_ia.sql en Supabase (guia_sesion.sugeridas no existe).');
  }
  if (r.sesion && !('prioridades' in r.sesion)) {
    throw new Error('Falta aplicar supabase/migrations/0006_guia_fase4.sql en Supabase (guia_sesion.prioridades no existe).');
  }
  if (r.sesion && !('primer_paso' in r.sesion)) {
    throw new Error('Falta aplicar supabase/migrations/0007_guia_fase5.sql en Supabase (guia_sesion.primer_paso no existe).');
  }
  const e = r.evaluacion;
  if (!e || !r.participante) throw new ErrorGuia(404, ERROR_NO_EXISTE);
  if (DIMENSIONES.some((d) => e[columnaIni(d) as `ini_${Letra}`] === null)) {
    throw new ErrorGuia(409, ERROR_SIN_PERFIL, { paso: 'test' });
  }
  const inicial = Object.fromEntries(DIMENSIONES.map((d) => [d, e[columnaIni(d) as `ini_${Letra}`]])) as Perfil;
  return {
    id,
    ev: { estado: e.estado, grupo: r.participante.grupo, inicial, carreraActual: r.participante.carrera_actual },
    sesion: r.sesion ? normalizarSesion(r.sesion) : null,
    notas: r.notas,
    mensajes: r.mensajes,
    carrerasMente: r.carreras,
    tarjetasReaccionadas: r.tarjetas_reaccionadas,
    familias,
    geo,
    cat,
    perfiles,
    trayectos,
    tarjetas,
    hechos,
    ofertas,
  };
}

/** 409 si la evaluación no está en curso. */
export function exigirEnCurso(ev: Evaluacion) {
  const cerrada = errorSiNoEnCurso(ev.estado);
  if (cerrada) throw new ErrorGuia(409, cerrada);
}

const normalizarSesion = (s: FilaGuiaSesion): FilaGuiaSesion => ({
  ...s,
  lugares_estudio: (s.lugares_estudio ?? []).map((x) => x.trim()),
  carreras_en_mente: Array.isArray(s.carreras_en_mente) ? s.carreras_en_mente : [],
  presiones: s.presiones ?? [],
  // Antes de la migración 0005 la fila no trae estas columnas.
  sugeridas: Array.isArray(s.sugeridas) ? s.sugeridas : null,
  finalistas: Array.isArray(s.finalistas) ? s.finalistas : [],
  // Antes de la migración 0006 la fila no trae estas columnas.
  prioridades: Array.isArray(s.prioridades) ? s.prioridades : [],
  eleccion: s.eleccion ?? null,
  plan_b: s.plan_b ?? null,
  // Antes de la migración 0007 la fila no trae estas columnas.
  universidad: s.universidad ?? null,
  universidad_b: s.universidad_b ?? null,
  primer_paso: s.primer_paso ?? null,
});

/** guia_sesion recién creada (los valores por defecto de la tabla). */
const sesionNueva = (id: string): FilaGuiaSesion => ({
  evaluacion_id: id,
  fase_actual: 1,
  fase_max: 1,
  residencia_provincia: null,
  lugares_estudio: [],
  lugares_no_sabe: false,
  carreras_en_mente: [],
  no_sabe_carreras: false,
  presiones: [],
  foco_actual: null,
  llamadas_ia: 0,
  iniciada_at: new Date().toISOString(),
  terminada_at: null,
  sugeridas: null,
  finalistas: [],
  prioridades: [],
  eleccion: null,
  plan_b: null,
  universidad: null,
  universidad_b: null,
  primer_paso: null,
});

// ---------------------------------------------------------------------
// Lo que escribe una acción: un lote, guardado con una llamada a guia_guardar (migración 0004)
// ---------------------------------------------------------------------
/** Auditoría de un mensaje de la IA (mensaje_guia.hechos_usados, respuesta_json y validacion). */
type Auditoria = { hechos_usados?: string[]; respuesta_json?: unknown; validacion?: unknown };
type MensajeNuevo = {
  id: string;
  fase: number;
  rol: RolMensaje;
  texto: string;
  accion: Record<string, unknown> | null;
  objetivo_turno: Objetivo | null;
} & Auditoria;
type NotaGuardada = Omit<FilaNota, 'activa' | 'created_at'> & { mensaje_id: string | null };
type Lote = {
  crear_sesion: boolean;
  sesion: Partial<FilaGuiaSesion>;
  terminar: boolean;
  desactivar: string[];
  mensajes: MensajeNuevo[];
  notas: NotaGuardada[];
  /** Llamadas a Gemini de esta acción: guia_guardar las suma a llamadas_ia (migración 0005). */
  llamadas_ia: number;
};
const loteVacio = (): Lote => ({ crear_sesion: false, sesion: {}, terminar: false, desactivar: [], mensajes: [], notas: [], llamadas_ia: 0 });

type Guardado = { sesion_creada: boolean; mensajes: { id: string; created_at: string }[]; notas: { id: string; created_at: string }[] };

const ERROR_OTRA_PESTANA = 'Tu guía cambió en otra pestaña. Recarga la página para ver lo último.';

/** Guarda el lote en una transacción (todo o nada). */
async function guardar(id: string, lote: Lote): Promise<Guardado> {
  const vacio =
    !lote.crear_sesion &&
    !lote.terminar &&
    !lote.desactivar.length &&
    !lote.mensajes.length &&
    !lote.notas.length &&
    !lote.llamadas_ia &&
    !Object.keys(lote.sesion).length;
  if (vacio) return { sesion_creada: false, mensajes: [], notas: [] };
  const { data, error } = await db.rpc('guia_guardar', { p_evaluacion: id, p_lote: lote });
  if (error) {
    if (error.message === 'guia_terminada') throw new ErrorGuia(409, ERROR_GUIA_TERMINADA);
    // uq_nota_activa: otra pestaña guardó la misma nota a la vez.
    if (error.code === '23505') throw new ErrorGuia(409, ERROR_OTRA_PESTANA);
    throw new Error(`guia_guardar: ${error.message}`);
  }
  return data as Guardado;
}

/** Mensajes del lote ya guardados, con su created_at. */
function mensajesGuardados(lote: Lote, g: Guardado): MensajeVista[] {
  const fecha = new Map(g.mensajes.map((m) => [m.id, m.created_at]));
  return lote.mensajes.map((m) => ({ id: m.id, fase: m.fase, rol: m.rol, texto: m.texto, created_at: fecha.get(m.id) ?? new Date().toISOString() }));
}

// ---------------------------------------------------------------------
// Contexto: lo leído + el estado de la agenda (sin consultas)
// ---------------------------------------------------------------------
type Contexto = {
  id: string;
  base: Base;
  /** Lo que la acción va a guardar (lo comparten el contexto de antes y el de después). */
  lote: Lote;
  ev: Evaluacion;
  sesion: FilaGuiaSesion;
  /** true si la sesión no existía y se crea con este lote. */
  nueva: boolean;
  familias: FamiliaGuia[];
  notas: FilaNota[];
  geo: Geo;
  cat: CatalogoGuia;
  /** Nombre de carreras en mente que ya no están en el catálogo visible. */
  nombresExtra: Record<string, string>;
  trayectos: Record<string, Trayecto | null>;
  tarjetas: FilaTarjeta[];
  agenda: EstadoAgenda;
  rankingTest: (FamiliaGuia & { afinidad: number })[];
};

function derivar(base: Base, sesion: FilaGuiaSesion, notas: FilaNota[], nueva: boolean, lote: Lote): Contexto {
  const { cat } = base;
  const rankingTest = rankingFamilias(base.ev.inicial, base.familias);
  const familiaTop1Test = rankingTest[0]?.id ?? null;

  const lb = lugaresDeBusqueda(sesion);
  const carrerasTop1EnLugares = familiaTop1Test ? carrerasDeFamilia(cat.lista, familiaTop1Test, lb).en.map((c) => c.id) : [];

  // familia de las carreras en mente que ya no estén en el catálogo visible
  const familiaDeCarrera = { ...cat.familiaDe };
  const nombresExtra: Record<string, string> = {};
  for (const c of base.carrerasMente) {
    if (cat.porId.has(c.id)) continue;
    familiaDeCarrera[c.id] = c.familia_id;
    nombresExtra[c.id] = c.nombre;
  }
  const prov = sesion.residencia_provincia;
  const trayectos: Record<string, Trayecto | null> = Object.fromEntries(
    lb.map((d) => [d, prov ? (base.trayectos.get(`${prov}|${d}`) ?? null) : null]),
  );

  const agendaSinTarjetas: EstadoAgenda = {
    fase: sesion.fase_actual,
    residencia_provincia: sesion.residencia_provincia,
    lugares_estudio: sesion.lugares_estudio,
    lugares_no_sabe: sesion.lugares_no_sabe,
    carreras_en_mente: sesion.carreras_en_mente,
    no_sabe_carreras: sesion.no_sabe_carreras,
    presiones: sesion.presiones,
    foco_actual: sesion.foco_actual,
    notas,
    trayectos,
    familiaDeCarrera,
    familiaTop1Test,
    carrerasTop1EnLugares,
    tarjetas: [],
    perfiles: base.perfiles,
    sugeridas: (sesion.sugeridas ?? []).map((s) => s.carrera_id),
    finalistas: sesion.finalistas,
    prioridades: sesion.prioridades,
    eleccion: sesion.eleccion,
    plan_b: sesion.plan_b,
    universidad: sesion.universidad,
    primer_paso: sesion.primer_paso,
    ofertasEleccion: [],
  };
  const eleccion = eleccionVigente(agendaSinTarjetas);
  agendaSinTarjetas.ofertasEleccion = eleccion ? ofertasEnLugaresDe(base, lb, eleccion).map((o) => o.oferta_id) : [];

  // Tarjetas de los focos (propias y de sus familias) y las ya reaccionadas.
  const focos = new Set(todosLosFocos(agendaSinTarjetas));
  const familiasFocos = new Set([...focos].map((c) => familiaDeCarrera[c]).filter((f): f is string => !!f));
  const reaccionadas = new Set(notas.filter((n) => n.tipo === 'reaccion' && n.tarjeta_id).map((n) => n.tarjeta_id!));
  const porId = new Map<string, FilaTarjeta>();
  for (const t of base.tarjetas) {
    if ((t.carrera_id && focos.has(t.carrera_id)) || (!t.carrera_id && familiasFocos.has(t.familia_id)) || reaccionadas.has(t.id)) porId.set(t.id, t);
  }
  for (const t of base.tarjetasReaccionadas) if (reaccionadas.has(t.id) && !porId.has(t.id)) porId.set(t.id, t);
  const tarjetas = [...porId.values()];

  return {
    id: base.id,
    base,
    lote,
    ev: base.ev,
    sesion,
    nueva,
    familias: base.familias,
    notas,
    geo: base.geo,
    cat,
    nombresExtra,
    trayectos,
    tarjetas,
    agenda: { ...agendaSinTarjetas, tarjetas },
    rankingTest,
  };
}

/** El contexto como queda después del lote, sin volver a leer la base. */
function despuesDelLote(antes: Contexto): Contexto {
  const { lote } = antes;
  const sesion = normalizarSesion({
    ...antes.sesion,
    ...lote.sesion,
    terminada_at: lote.terminar ? new Date().toISOString() : antes.sesion.terminada_at,
    llamadas_ia: (antes.sesion.llamadas_ia ?? 0) + lote.llamadas_ia,
  });
  const fuera = new Set(lote.desactivar);
  const ahora = new Date().toISOString();
  const notas: FilaNota[] = [
    ...antes.notas.filter((n) => !fuera.has(n.id)),
    ...lote.notas.map(({ mensaje_id, ...n }) => {
      void mensaje_id;
      return { ...n, activa: true, created_at: ahora };
    }),
  ];
  return derivar(antes.base, sesion, notas, false, lote);
}

const rankingDe = (ctx: Contexto) =>
  rankingFinal(ctx.rankingTest, {
    notas: ctx.notas as NotaPuntaje[],
    familiaDeCarrera: ctx.agenda.familiaDeCarrera,
    perfiles: ctx.agenda.perfiles,
  });

// ---------------------------------------------------------------------
// Fase 2: datos clave del foco y fuentes de sus tarjetas (de la caché)
// ---------------------------------------------------------------------
type Extras = {
  datos: LienzoFase2['datos'] | null;
  /** id de hecho → nombre de la fuente (para las tarjetas del foco). */
  fuentes: Record<string, string>;
};

const datoDe = (hechos: FilaHecho[]): DatoClave | null => {
  if (!hechos.length) return null;
  return {
    texto: hechos[0].texto_corto,
    fuente: unicos(hechos.map((h) => h.fuente_nombre)).join(' · '),
    url: hechos[0].url,
    hecho_ids: hechos.map((h) => h.id),
  };
};

/** Duración: un solo texto si todas las ofertas coinciden; si no, «de 5 a 7 años». */
function duracionDe(hechos: FilaHecho[]): DatoClave | null {
  if (!hechos.length) return null;
  const textos = unicos(hechos.map((h) => h.texto_corto));
  const anios = hechos.map((h) => Number(h.valor)).filter((x) => Number.isFinite(x));
  const texto = textos.length === 1 || !anios.length ? textos[0] : `de ${Math.min(...anios)} a ${Math.max(...anios)} años`;
  return {
    texto,
    fuente: unicos(hechos.map((h) => h.fuente_nombre)).join(' · '),
    url: hechos.length === 1 ? hechos[0].url : null,
    hecho_ids: hechos.map((h) => h.id),
  };
}

// ---------------------------------------------------------------------
// Fase 4: la balanza (comparativa de las finalistas, de la caché y las notas)
// ---------------------------------------------------------------------
const numeros = (xs: (number | null)[]) => xs.filter((x): x is number => x != null && Number.isFinite(x));

/** Pensión: un solo texto si todas coinciden; si no, «de S/ 900 a S/ 2500 por ciclo». */
function pensionDe(hechos: FilaHecho[]): DatoClave | null {
  if (!hechos.length) return null;
  const textos = unicos(hechos.map((h) => h.texto_corto));
  const mins = numeros(hechos.map((h) => valorNumerico(h.valor, 'min')));
  const maxs = numeros(hechos.map((h) => valorNumerico(h.valor, 'max')));
  const texto = textos.length === 1 || !mins.length ? textos[0] : `de S/ ${Math.min(...mins)} a S/ ${Math.max(...maxs)} por ciclo`;
  return {
    texto,
    fuente: unicos(hechos.map((h) => h.fuente_nombre)).join(' · '),
    url: hechos.length === 1 ? hechos[0].url : null,
    hecho_ids: hechos.map((h) => h.id),
  };
}

/** Admisión: las modalidades distintas de sus universidades (hasta 3). */
function admisionDe(hechos: FilaHecho[]): DatoClave | null {
  if (!hechos.length) return null;
  return {
    texto: unicos(hechos.map((h) => h.texto_corto)).slice(0, 3).join(' · '),
    fuente: unicos(hechos.map((h) => h.fuente_nombre)).join(' · '),
    url: hechos.length === 1 ? hechos[0].url : null,
    hecho_ids: hechos.map((h) => h.id),
  };
}

/** Horas para comparar cercanía: misma ciudad 0, sin carretera 999, sin estimado null. */
const horasComparables = (t: Trayecto | null | undefined) => (!t ? null : mismaCiudad(t) ? 0 : t.sin_ruta || t.horas == null ? 999 : t.horas);

/**
 * Fase 5: ofertas de la carrera en los lugares (en su orden), una por universidad y departamento:
 * si tiene varios locales, la que tenga hechos verificados.
 */
function ofertasEnLugaresDe(base: Base, lugares: string[], carrera: string): (FilaOfertaCatalogo & { codigo: string })[] {
  const porNombre = new Map<string, string>();
  for (const d of lugares) {
    const n = base.geo.nombreCatalogo.get(d);
    if (n) porNombre.set(n, d);
  }
  const conHechos = new Set(base.hechos.deOferta.filter((h) => h.carrera_id === carrera).map((h) => h.oferta_id));
  const elegidas = new Map<string, FilaOfertaCatalogo & { codigo: string }>();
  for (const o of base.ofertas.get(carrera) ?? []) {
    const codigo = porNombre.get(o.departamento);
    if (!codigo) continue;
    const clave = `${o.institucion}|${codigo}`;
    const previa = elegidas.get(clave);
    if (!previa || (!conHechos.has(previa.oferta_id) && conHechos.has(o.oferta_id))) elegidas.set(clave, { ...o, codigo });
  }
  return [...elegidas.values()].sort(
    (a, b) => lugares.indexOf(a.codigo) - lugares.indexOf(b.codigo) || a.institucion.localeCompare(b.institucion, 'es'),
  );
}

/** Fase 5: una oferta con sus datos verificados (textos de los hechos vigentes) y su viaje. */
function ofertaPlanDe(ctx: Contexto, o: FilaOfertaCatalogo & { codigo: string }): OfertaPlanVista {
  const hechos = ctx.base.hechos.deOferta.filter((h) => h.oferta_id === o.oferta_id).map((h) => h.hecho);
  const de = (atributo: string) => hechos.filter((h) => h.atributo_clave === atributo);
  return {
    oferta_id: o.oferta_id,
    universidad: o.institucion,
    siglas: o.siglas,
    gestion: o.gestion,
    departamento: o.codigo,
    departamento_nombre: nombreDep(ctx, o.codigo),
    enlace: o.enlace_oficial || o.web || null,
    modalidad: o.modalidad,
    duracion: duracionDe(de('duracion_anios'))?.texto ?? null,
    pension: pensionDe(de('pension_ciclo'))?.texto ?? null,
    admision: admisionDe(de('modalidades_admision'))?.texto ?? null,
    trayecto: vistaTrayecto(ctx.trayectos[o.codigo]),
  };
}

const ofertasPlan = (ctx: Contexto, carrera: string) =>
  ofertasEnLugaresDe(ctx.base, lugaresDeBusqueda(ctx.sesion), carrera).map((o) => ofertaPlanDe(ctx, o));

/** Fase 5: el plan completo (opciones con sus universidades y los próximos pasos). */
function planDe(ctx: Contexto): { opciones: OpcionPlan[]; pasos: PasoPlan[] } {
  const { agenda, sesion } = ctx;
  const eleccion = eleccionVigente(agenda);
  const planB = planBVigente(agenda);
  const opcion = (rol: OpcionPlan['rol'], c: string, elegida: string | null): OpcionPlan => {
    const ofertas = ofertasPlan(ctx, c);
    return { rol, carrera: carreraVista(ctx, c), ofertas, elegida: elegida && ofertas.some((o) => o.oferta_id === elegida) ? elegida : null };
  };
  const opciones = [
    ...(eleccion ? [opcion('primera', eleccion, sesion.universidad)] : []),
    ...(planB ? [opcion('plan_b', planB, sesion.universidad_b)] : []),
  ];
  const primera = opciones.find((o) => o.rol === 'primera');
  const segunda = opciones.find((o) => o.rol === 'plan_b');
  const ofertaDe = (o: OpcionPlan | undefined) => o?.ofertas.find((x) => x.oferta_id === o.elegida) ?? null;
  const elegida = ofertaDe(primera);
  const t = elegida ? ctx.trayectos[elegida.departamento] : null;
  const lejos = t && !mismaCiudad(t) && (t.sin_ruta || t.horas == null || t.horas > 4) ? frecuenciaVisitas(t) : null;
  const pasos = pasosDelPlan({
    carrera: primera?.carrera.nombre ?? null,
    oferta: elegida,
    planB: segunda ? { carrera: segunda.carrera.nombre, oferta: ofertaDe(segunda) } : null,
    presiones: sesion.presiones,
    lejos,
  });
  return { opciones, pasos };
}

function carreraVista(ctx: Contexto, id: string): CarreraVista {
  const c = ctx.cat.porId.get(id);
  const familia_id = c?.familia_id ?? ctx.agenda.familiaDeCarrera[id] ?? null;
  const nombres = Object.fromEntries(ctx.geo.departamentos.map((d) => [d.codigo, d.nombre]));
  return {
    id,
    nombre: nombreCarrera(ctx, id),
    familia_id,
    familia: nombreFamilia(ctx, familia_id),
    oferta: c ? ofertaEnLugares(c, lugaresDeBusqueda(ctx.sesion), nombres) : [],
    en_mente: ctx.sesion.carreras_en_mente.includes(id),
  };
}

type Balanza = { filas: FilaBalanzaVista[]; valores: ValoresCarrera[]; mejores: ReturnType<typeof mejoresPorCriterio>; hechoIds: string[] };

/** Todo lo que se compara de cada finalista (sección 4c). */
function balanzaDe(ctx: Contexto): Balanza {
  const { agenda, sesion } = ctx;
  const nombresCat = new Set(
    lugaresDeBusqueda(sesion)
      .map((d) => ctx.geo.nombreCatalogo.get(d))
      .filter((x): x is string => !!x),
  );
  const ranking = rankingDe(ctx);
  const focos2 = focosFase2(agenda);
  const sugeridas = new Set((sesion.sugeridas ?? []).map((s) => s.carrera_id));
  const { deOferta, deCarrera } = ctx.base.hechos;

  const filas = finalistasVigentes(agenda).map((c) => {
    const vc = carreraVista(ctx, c);
    const deEsta = deOferta.filter((d) => d.carrera_id === c && nombresCat.has(d.departamento)).map((d) => d.hecho);
    const de = (atributo: string) => deEsta.filter((h) => h.atributo_clave === atributo);
    const ingresos = (deCarrera.get(c) ?? []).filter((h) => h.atributo_clave === 'ingreso_egresados');
    const datos = {
      duracion: duracionDe(de('duracion_anios')),
      ingreso: datoDe(ingresos),
      pension: pensionDe(de('pension_ciclo')),
      admision: admisionDe(de('modalidades_admision')),
    };
    const cerca =
      vc.oferta
        .map((o) => ({ o, t: ctx.trayectos[o.departamento] ?? null }))
        .sort((a, b) => (horasComparables(a.t) ?? 1e9) - (horasComparables(b.t) ?? 1e9))[0] ?? null;
    const reacciones = ctx.notas.filter((n) => n.tipo === 'reaccion' && n.carrera_id === c);
    const cuenta = (v: ValorReaccion) => reacciones.filter((n) => n.valor === v).length;
    const puesto = vc.familia_id ? ranking.findIndex((f) => f.id === vc.familia_id) : -1;
    const valor: ValoresCarrera = {
      carrera_id: c,
      gusto: puntajeGusto(reacciones.map((n) => n.valor as ValorReaccion)),
      afinidad: puesto >= 0 ? ranking[puesto].final : null,
      duracion: numeros(de('duracion_anios').map((h) => valorNumerico(h.valor, 'min'))).reduce<number | null>((m, x) => (m == null ? x : Math.min(m, x)), null),
      ingresos: numeros(ingresos.map((h) => valorNumerico(h.valor, 'max'))).reduce<number | null>((m, x) => (m == null ? x : Math.max(m, x)), null),
      costo: numeros(de('pension_ciclo').map((h) => valorNumerico(h.valor, 'min'))).reduce<number | null>((m, x) => (m == null ? x : Math.min(m, x)), null),
      cercania: cerca ? horasComparables(cerca.t) : null,
    };
    const fila: Omit<FilaBalanzaVista, 'destaca'> = {
      carrera: vc,
      origen: sugeridas.has(c) && !focos2.includes(c) ? 'sugerida' : focos2.includes(c) && !vc.en_mente ? 'test' : 'mente',
      familia_puesto: puesto >= 0 ? puesto + 1 : null,
      datos,
      cercania: cerca ? { departamento: cerca.o.departamento, nombre: cerca.o.nombre, trayecto: vistaTrayecto(cerca.t) } : null,
      reacciones: { entusiasma: cuenta('entusiasma'), aceptaria: cuenta('aceptaria'), desanimaria: cuenta('desanimaria') },
      motivo: ctx.notas.find((n) => n.tipo === 'motivo_carrera' && n.carrera_id === c)?.resumen ?? null,
      porques: reacciones.map((n) => n.resumen?.trim()).filter((x): x is string => !!x).slice(0, 3),
    };
    return { fila, valor, ids: Object.values(datos).flatMap((d) => d?.hecho_ids ?? []) };
  });
  const valores = filas.map((f) => f.valor);
  const mejores = mejoresPorCriterio(valores);
  return {
    filas: filas.map(({ fila }) => ({ ...fila, destaca: coincidencias(fila.carrera.id, mejores, sesion.prioridades) })),
    valores,
    mejores,
    hechoIds: unicos(filas.flatMap((f) => f.ids)),
  };
}

function calcularExtras(ctx: Contexto): Extras {
  const foco = ctx.sesion.fase_actual >= 2 ? focoVigente(ctx.agenda) : null;
  if (!foco) return { datos: null, fuentes: {} };
  const { hechos } = ctx.base;
  const porId = new Map(ctx.tarjetas.map((t) => [t.id, t]));
  const hechoIds = unicos(tarjetasDelFoco(foco, ctx.agenda).slice(0, 6).flatMap((t) => porId.get(t.id)?.hechos ?? []));
  const nombresCatalogo = new Set(
    lugaresDeBusqueda(ctx.sesion)
      .map((d) => ctx.geo.nombreCatalogo.get(d))
      .filter((x): x is string => !!x),
  );
  const duraciones = hechos.duraciones.filter((d) => d.carrera_id === foco && nombresCatalogo.has(d.departamento)).map((d) => d.hecho);
  const deCarrera = hechos.deCarrera.get(foco) ?? [];
  const fuentes: Record<string, string> = {};
  for (const h of hechoIds) {
    const x = hechos.porId.get(h);
    if (x) fuentes[h] = x.fuente_nombre;
  }
  return {
    datos: {
      duracion: duracionDe(duraciones),
      despues_de_egresar: datoDe(deCarrera.filter((h) => h.atributo_clave === 'servicio_post_egreso')),
      ingreso_egresados: datoDe(deCarrera.filter((h) => h.atributo_clave === 'ingreso_egresados')),
    },
    fuentes,
  };
}

// ---------------------------------------------------------------------
// Armado del estado
// ---------------------------------------------------------------------
const nombreDep = (ctx: Contexto, d: string) => ctx.geo.depPorCodigo.get(d)?.nombre ?? d;
const nombreCarrera = (ctx: Contexto, c: string) => ctx.cat.porId.get(c)?.nombre ?? ctx.nombresExtra[c] ?? 'Carrera';
const nombreFamilia = (ctx: Contexto, f: string | null) => (f ? (ctx.familias.find((x) => x.id === f)?.nombre ?? null) : null);

const vistaNota = (n: FilaNota): NotaVista => ({
  id: n.id,
  tipo: n.tipo,
  departamento: n.departamento?.trim() ?? null,
  carrera_id: n.carrera_id,
  tarjeta_id: n.tarjeta_id,
  presion: n.presion,
  eje: n.eje,
  valor: n.valor,
  resumen: n.resumen,
  cita: n.cita,
  origen: n.origen,
  created_at: n.created_at,
});

function vistaTrayecto(t: Trayecto | null | undefined): TrayectoVista | null {
  if (!t) return null;
  return { km: t.km, horas: t.horas, sin_ruta: t.sin_ruta, misma_ciudad: mismaCiudad(t), horas_texto: horasTexto(t), frecuencia: frecuenciaVisitas(t) };
}

function contextoTextos(ctx: Contexto, extras: Extras): ContextoTextos {
  const carreras: Record<string, string> = {};
  for (const c of [...ctx.sesion.carreras_en_mente, ...todosLosFocos(ctx.agenda)]) carreras[c] = nombreCarrera(ctx, c);
  const reacciones: Record<string, ValorReaccion> = {};
  for (const n of ctx.notas) if (n.tipo === 'reaccion' && n.tarjeta_id) reacciones[n.tarjeta_id] = n.valor as ValorReaccion;
  const prov = ctx.sesion.residencia_provincia ? ctx.geo.provPorCodigo.get(ctx.sesion.residencia_provincia) : undefined;
  const foco = focoVigente(ctx.agenda);
  const dato = (d: DatoClave | null | undefined): DatoTexto | null => (d ? { texto: d.texto, fuente: d.fuente } : null);
  return {
    provincia: prov?.nombre ?? null,
    departamentos: Object.fromEntries(ctx.geo.departamentos.map((d) => [d.codigo, { nombre: d.nombre, capital: d.capital }])),
    trayectos: ctx.trayectos,
    carreras,
    tarjetas: Object.fromEntries(ctx.tarjetas.map((t) => [t.id, t.titulo])),
    reacciones,
    datosFoco:
      foco && extras.datos
        ? {
            carrera_id: foco,
            duracion: dato(extras.datos.duracion),
            servicio: dato(extras.datos.despues_de_egresar),
            ingreso: dato(extras.datos.ingreso_egresados),
          }
        : null,
  };
}

const sinOkPendiente = ({ ok, ...o }: Pendiente) => {
  void ok;
  return o as Objetivo;
};

function vistaPendientes(ps: Pendiente[], t: ContextoTextos): PendienteVista[] {
  const ahora = ps.findIndex((p) => !p.ok);
  return ps.map((p, i) => {
    const objetivo = sinOkPendiente(p);
    return { objetivo, etiqueta: etiquetaPendiente(objetivo, t), estado: p.ok ? 'hecho' : i === ahora ? 'ahora' : 'por_hacer' };
  });
}

const vistaAvance = (a: Avance, t: ContextoTextos): AvanceVista => ({
  ok: a.ok,
  faltan: a.faltan.map((o) => ({ objetivo: o, etiqueta: etiquetaPendiente(o as Objetivo, t) })),
});

/** Resumen del cierre provisional (sección 12), con las carreras que puso en la balanza. */
function textoCierre(ctx: Contexto, top3: { id: string; nombre: string }[]): string {
  const finalistas = finalistasVigentes(ctx.agenda).map((c) => nombreCarrera(ctx, c));
  const eleccion = eleccionVigente(ctx.agenda);
  const planB = planBVigente(ctx.agenda);
  const elegida = eleccion
    ? `; tu primera opción es ${nombreCarrera(ctx, eleccion)}${planB ? ` y tu plan B, ${nombreCarrera(ctx, planB)}` : ''}`
    : '';
  const balanza = finalistas.length ? ` Pusiste en la balanza ${lista(finalistas)}${elegida}.` : '';
  const plan = ctx.sesion.fase_actual >= 5 ? textoPlan(ctx) : '';
  return textoCierreBase(ctx, top3) + balanza + plan;
}

/** Cierre: dónde postularía y su primer paso. */
function textoPlan(ctx: Contexto): string {
  const { opciones } = planDe(ctx);
  const primera = opciones.find((o) => o.rol === 'primera');
  const u = primera?.ofertas.find((o) => o.oferta_id === primera.elegida);
  const donde = u && primera ? ` Postularías a ${primera.carrera.nombre} en ${nombreUniversidad(u)}.` : '';
  const paso = ctx.sesion.primer_paso?.trim() ? ` Tu primer paso: ${ctx.sesion.primer_paso.trim().replace(/\.$/, '')}.` : '';
  return donde + paso;
}

function textoCierreBase(ctx: Contexto, top3: { id: string; nombre: string }[]): string {
  if (ctx.ev.grupo === 'uni') {
    const c = ctx.ev.carreraActual;
    if (c && c.familia_id && top3.some((f) => f.id === c.familia_id)) {
      return `Tu carrera, ${c.nombre}, está entre tus familias más afines: lo que te gusta hacer encaja con lo que estudias.`;
    }
    return 'Tu carrera no salió entre tus primeras familias. Esto es solo una evaluación de intereses, no un juicio sobre tu carrera ni sobre cómo te irá. Si te dio curiosidad, puedes investigar más por tu cuenta. Te dejamos tus resultados.';
  }
  const enMente = ctx.sesion.carreras_en_mente.map((c) => nombreCarrera(ctx, c));
  const inicio = enMente.length ? `Empezaste con ${lista(enMente)}.` : 'Empezaste sin carreras en mente.';
  return `${inicio} Tu test apuntaba a ${ctx.rankingTest[0]?.nombre ?? 'tu familia más afín'}. Después de conocer la realidad, tus familias más afines son ${lista(top3.map((f) => f.nombre))}.`;
}

/** Tope de llamadas a la IA por evaluación (sección 9); después, modo guiado. */
export const MAX_LLAMADAS_IA = 40;

function estadoIa(s: FilaGuiaSesion): EstadoGuia['ia'] {
  const restantes = Math.max(0, MAX_LLAMADAS_IA - (s.llamadas_ia ?? 0));
  return { disponible: iaConfigurada() && restantes > 0 && !s.terminada_at, restantes };
}

function armar(ctx: Contexto, extras: Extras, mensajes: MensajeVista[]): EstadoGuia {
  const { sesion, agenda } = ctx;
  const t = contextoTextos(ctx, extras);
  const lb = lugaresDeBusqueda(sesion);
  const nombres = Object.fromEntries(ctx.geo.departamentos.map((d) => [d.codigo, d.nombre]));
  const notaDe = (f: (n: FilaNota) => boolean) => {
    const n = ctx.notas.filter(f).at(-1);
    return n ? vistaNota(n) : null;
  };
  const vistaCarrera = (id: string): CarreraVista => {
    const c = ctx.cat.porId.get(id);
    const familia_id = c?.familia_id ?? agenda.familiaDeCarrera[id] ?? null;
    return {
      id,
      nombre: nombreCarrera(ctx, id),
      familia_id,
      familia: nombreFamilia(ctx, familia_id),
      oferta: c ? ofertaEnLugares(c, lb, nombres) : [],
      en_mente: sesion.carreras_en_mente.includes(id),
    };
  };

  const ranking = rankingDe(ctx);
  const codigo = codigoHolland(ctx.ev.inicial);
  const prov = sesion.residencia_provincia ? ctx.geo.provPorCodigo.get(sesion.residencia_provincia) : undefined;
  const depRes = prov ? ctx.geo.depPorCodigo.get(prov.departamento_codigo) : undefined;

  const fase1: FamiliaFase1[] = ctx.rankingTest.map((f, i) => {
    const { en, otras } = carrerasDeFamilia(ctx.cat.lista, f.id, lb);
    return {
      id: f.id,
      nombre: f.nombre,
      descripcion: f.descripcion,
      afinidad: f.afinidad,
      top: i < 3 ? i + 1 : null,
      ficha: { que_se_hace: f.que_se_hace, cursos_tipicos: f.cursos_tipicos, donde_se_trabaja: f.donde_se_trabaja },
      carreras: en.map((c) => vistaCarrera(c.id)),
      otras_carreras: otras,
    };
  });

  const fase: 1 | 2 | 3 | 4 | 5 = sesion.fase_actual >= 5 ? 5 : sesion.fase_actual >= 4 ? 4 : sesion.fase_actual >= 3 ? 3 : sesion.fase_actual >= 2 ? 2 : 1;
  const focos2 = focosFase2(agenda);
  const focos = fase >= 4 ? [] : fase === 3 ? focosFase3(agenda) : focos2;
  const foco = focoVigente(agenda);
  const sugeridas = new Map((sesion.sugeridas ?? []).map((s) => [s.carrera_id, s]));
  const esDeTest = (c: string) => focos2.includes(c) && !sesion.carreras_en_mente.includes(c);

  /** El lienzo de una carrera en foco (fases 2 y 3). */
  const lienzoFoco = (foco: string): LienzoFase2 => {
    const porId = new Map(ctx.tarjetas.map((x) => [x.id, x]));
    const familiaFoco = agenda.familiaDeCarrera[foco] ?? null;
    const fichaFam = ctx.familias.find((f) => f.id === familiaFoco);
    const tarjetas: TarjetaVista[] = tarjetasDelFoco(foco, agenda)
      .slice(0, 6)
      .map((ta, i) => {
        const fila = porId.get(ta.id)!;
        const r = notaDe((n) => n.tipo === 'reaccion' && n.tarjeta_id === ta.id);
        return {
          id: fila.id,
          tipo: fila.tipo,
          titulo: fila.titulo,
          texto: fila.texto,
          eje: fila.eje,
          orden: fila.orden,
          obligatoria: i < TARJETAS_OBLIGATORIAS,
          de_familia: fila.carrera_id === null,
          fuentes: unicos(fila.hechos.map((h) => extras.fuentes[h]).filter((x): x is string => !!x)),
          reaccion: r,
          porque: r?.resumen?.trim() ? r.resumen : null,
        };
      });
    const eje = ejeDelFoco(foco, agenda);
    const vc = vistaCarrera(foco);
    return {
      foco: { ...vc, de_test: esDeTest(foco) },
      pendientes: vistaPendientes(pendientesFoco(foco, agenda), t),
      progreso: progresoFoco(foco, agenda),
      datos: extras.datos ?? { duracion: null, despues_de_egresar: null, ingreso_egresados: null },
      donde: vc.oferta.map((o) => ({ ...o, trayecto: vistaTrayecto(ctx.trayectos[o.departamento]) })),
      ficha: {
        que_se_hace: fichaFam?.que_se_hace ?? null,
        cursos_tipicos: fichaFam?.cursos_tipicos ?? null,
        donde_se_trabaja: fichaFam?.donde_se_trabaja ?? null,
      },
      tarjetas,
      aviso_tarjetas: tarjetas.length
        ? null
        : 'El equipo todavía no redactó tarjetas verificadas para esta carrera. Igual puedes preguntarle a Rumbo.',
      eje: eje ? { eje, nombre: NOMBRE_EJE[eje], nota: notaDe((n) => n.tipo === 'eje' && n.eje === eje) } : null,
    };
  };

  const fase2 = fase === 2 && foco ? lienzoFoco(foco) : null;

  let fase3: LienzoFase3 | null = null;
  if (fase === 3) {
    const elegidas = finalistasVigentes(agenda);
    const pendiente = pendientesFase3(agenda).at(-1)!;
    const candidatas: CandidataVista[] = candidatasFinalistas(agenda).map((c) => ({
      ...vistaCarrera(c),
      origen: sugeridas.has(c) && !focos2.includes(c) ? 'sugerida' : esDeTest(c) ? 'test' : 'mente',
      seleccionada: elegidas.includes(c),
    }));
    fase3 = {
      sugeridas: focosFase3(agenda).map((c) => ({
        carrera: vistaCarrera(c),
        razon: sugeridas.get(c)?.razon ?? '',
        origen: sugeridas.get(c)?.origen ?? 'regla',
      })),
      foco: foco ? lienzoFoco(foco) : null,
      candidatas,
      balanza: {
        min: minFinalistas(agenda),
        max: MAX_FINALISTAS,
        elegidas: elegidas.length,
        pendiente: vistaPendientes([pendiente], t)[0],
      },
    };
  }

  const siguiente = siguientePendiente(agenda);
  const avance2 = puedeAvanzar(2, agenda);
  const avance3 = puedeAvanzar(3, agenda);
  const avance4 = puedeAvanzar(4, agenda);
  const avance5 = puedeAvanzar(5, agenda);

  let fase5: LienzoFase5 | null = null;
  if (fase === 5) {
    const plan = planDe(ctx);
    fase5 = { ...plan, primer_paso: sesion.primer_paso, pendientes: vistaPendientes(pendientesFase5(agenda), t) };
  }

  let fase4: LienzoFase4 | null = null;
  if (fase === 4) {
    const b = balanzaDe(ctx);
    const eleccion = eleccionVigente(agenda);
    fase4 = {
      criterios: CRITERIOS.map((id) => ({ id, nombre: NOMBRE_CRITERIO[id], mide: DETALLE_CRITERIO[id].mide })),
      prioridades: sesion.prioridades,
      filas: b.filas,
      mejores: b.mejores,
      eleccion,
      plan_b: planBVigente(agenda),
      nota_eleccion: eleccion ? notaDe((n) => n.tipo === 'eleccion' && n.carrera_id === eleccion) : null,
      pendientes: vistaPendientes(pendientesFase4(agenda), t),
    };
  }
  const top3 = ranking.slice(0, 3);

  return {
    evaluacion_id: ctx.id,
    grupo: ctx.ev.grupo,
    fase,
    fase_max: sesion.fase_max,
    terminada: !!sesion.terminada_at,
    perfil: { inicial: ctx.ev.inicial, codigo, nombre: nombrePerfil(codigo) },
    ranking: ranking.map((f) => ({ id: f.id, nombre: f.nombre, base: f.base, ajuste: f.ajuste, final: f.final })),
    residencia:
      prov && depRes
        ? { provincia: { codigo: prov.codigo, nombre: prov.nombre, capital: prov.capital }, departamento: { codigo: depRes.codigo, nombre: depRes.nombre } }
        : null,
    lugares: sesion.lugares_estudio.map((d) => {
      const dep = ctx.geo.depPorCodigo.get(d);
      return {
        codigo: d,
        nombre: dep?.nombre ?? d,
        capital: dep?.capital ?? '',
        trayecto: vistaTrayecto(ctx.trayectos[d]),
        pide_lejania: pideLejania(ctx.trayectos[d]),
        nota: notaDe((n) => n.tipo === 'lugar' && n.departamento?.trim() === d),
      };
    }),
    lugares_no_sabe: sesion.lugares_no_sabe,
    lugares_busqueda: lb.map((d) => ({ codigo: d, nombre: nombreDep(ctx, d) })),
    carreras_en_mente: sesion.carreras_en_mente.map((c) => ({
      ...vistaCarrera(c),
      motivo: notaDe((n) => n.tipo === 'motivo_carrera' && n.carrera_id === c),
    })),
    no_sabe_carreras: sesion.no_sabe_carreras,
    presiones: sesion.presiones,
    notas: ctx.notas.map(vistaNota),
    tarjetas_reaccionadas: Object.fromEntries(
      ctx.notas
        .filter((n) => n.tipo === 'reaccion' && n.tarjeta_id)
        .map((n) => [n.tarjeta_id!, { titulo: t.tarjetas[n.tarjeta_id!] ?? '', carrera_id: n.carrera_id }]),
    ),
    focos: focos.map((c) => {
      const progreso = progresoFoco(c, agenda);
      return {
        carrera_id: c,
        nombre: nombreCarrera(ctx, c),
        de_test: esDeTest(c),
        sugerida: fase === 3,
        progreso,
        completo: progreso.hechos === progreso.total,
      };
    }),
    foco_actual: foco,
    lienzo: { fase1: { familias: fase1 }, fase2, fase3, fase4, fase5 },
    pendientes:
      fase === 1
        ? vistaPendientes(pendientesFase1(agenda), t)
        : fase === 5
          ? (fase5?.pendientes ?? [])
          : fase === 4
          ? (fase4?.pendientes ?? [])
          : foco
            ? vistaPendientes(pendientesFoco(foco, agenda), t)
            : [],
    siguiente: {
      objetivo: siguiente,
      clave: claveObjetivo(siguiente),
      etiqueta: etiquetaPendiente(siguiente, t),
      pregunta: preguntaDe(siguiente, t),
      sugerencias: sugerenciasDe(siguiente, t).map(({ id, texto }) => ({ id, texto })),
    },
    avance: {
      fase1: vistaAvance(puedeAvanzar(1, agenda), t),
      fase2: vistaAvance(avance2, t),
      fase3: vistaAvance(avance3, t),
      fase4: vistaAvance(avance4, t),
      fase5: vistaAvance(avance5, t),
    },
    cierre: (fase === 5 && avance5.ok) || sesion.terminada_at ? { texto: textoCierre(ctx, top3) } : null,
    ia: estadoIa(sesion),
    mensajes,
    nota_osm: NOTA_OSM,
  };
}

// ---------------------------------------------------------------------
// Mensajes y notas: van al lote de la acción y se guardan juntos al final (guardar)
// ---------------------------------------------------------------------
function registrar(
  ctx: Contexto,
  rol: RolMensaje,
  texto: string,
  extra: { fase?: number; accion?: Record<string, unknown>; objetivo_turno?: Objetivo | null } & Auditoria = {},
): string {
  const id = crypto.randomUUID();
  ctx.lote.mensajes.push({
    id,
    fase: Math.min(Math.max(extra.fase ?? ctx.sesion.fase_actual, 1), 5),
    rol,
    texto,
    accion: extra.accion ?? null,
    objetivo_turno: extra.objetivo_turno ?? null,
    ...(extra.hechos_usados ? { hechos_usados: extra.hechos_usados } : {}),
    ...(extra.respuesta_json !== undefined ? { respuesta_json: extra.respuesta_json } : {}),
    ...(extra.validacion !== undefined ? { validacion: extra.validacion } : {}),
  });
  return id;
}

type NotaNueva = Partial<Omit<FilaNota, 'id' | 'activa' | 'created_at'>> & { tipo: FilaNota['tipo']; origen: FilaNota['origen'] };

/**
 * Nota activa nueva. Si hay una previa, se desactiva en el mismo lote (índice uq_nota_activa)
 * y la nueva queda con reemplaza_a. guia_guardar lo hace en una transacción.
 */
function guardarNota(ctx: Contexto, nueva: NotaNueva, previa: FilaNota | null, mensajeId: string) {
  if (previa) ctx.lote.desactivar.push(previa.id);
  ctx.lote.notas.push({
    id: crypto.randomUUID(),
    departamento: null,
    carrera_id: null,
    tarjeta_id: null,
    presion: null,
    eje: null,
    valor: null,
    resumen: null,
    cita: null,
    ...nueva,
    reemplaza_a: previa?.id ?? null,
    mensaje_id: mensajeId,
  });
}

function desactivar(ctx: Contexto, ids: string[]) {
  ctx.lote.desactivar.push(...ids);
}

function actualizarSesion(ctx: Contexto, cambios: Partial<FilaGuiaSesion>) {
  Object.assign(ctx.lote.sesion, cambios);
}

// ---------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------
/** Primera visita: saludo y primera pregunta (texto de respaldo, sin IA). */
function saludar(ctx: Contexto, extras: Extras) {
  ctx.lote.crear_sesion = true;
  const top3 = ctx.rankingTest.slice(0, 3).map((f) => f.nombre);
  for (const texto of saludoInicial(codigoHolland(ctx.ev.inicial), top3)) registrar(ctx, 'ia', texto);
  const obj = siguientePendiente(ctx.agenda);
  registrar(ctx, 'ia', preguntaDe(obj, contextoTextos(ctx, extras)), { objetivo_turno: obj });
}

/**
 * GET /api/guia/estado: el estado completo con los últimos MENSAJES_INICIALES mensajes de cada
 * fase. Una lectura; en la primera visita, también una escritura (sesión, saludo y pregunta).
 */
export async function estadoGuia(id: string, reintento = false): Promise<EstadoGuia> {
  const base = await leerBase(id, MENSAJES_INICIALES);
  exigirEnCurso(base.ev);
  const ctx = derivar(base, base.sesion ?? sesionNueva(id), base.notas, !base.sesion, loteVacio());
  const extras = calcularExtras(ctx);
  if (!ctx.nueva) return armar(ctx, extras, base.mensajes);
  saludar(ctx, extras);
  const g = await guardar(id, ctx.lote);
  if (!g.sesion_creada) {
    // Otra pestaña la creó (y saludó) primero: se lee la suya.
    if (reintento) throw new Error('guia_sesion: no se pudo crear ni leer');
    return estadoGuia(id, true);
  }
  return armar(ctx, extras, mensajesGuardados(ctx.lote, g));
}

/** GET /api/guia/carreras?q=: buscador nacional con la oferta en los lugares del alumno. */
export async function buscarCarrerasGuia(id: string, q: string): Promise<CarreraVista[]> {
  const base = await leerBase(id, 0);
  exigirEnCurso(base.ev);
  const sesion = base.sesion ?? sesionNueva(id);
  const lb = lugaresDeBusqueda(sesion);
  const nombres = Object.fromEntries(base.geo.departamentos.map((d) => [d.codigo, d.nombre]));
  const familias = new Map(base.familias.map((f) => [f.id, f.nombre]));
  return buscarCarreras(base.cat.lista, q, lb).map((c) => ({
    id: c.id,
    nombre: c.nombre,
    familia_id: c.familia_id,
    familia: c.familia_id ? (familias.get(c.familia_id) ?? null) : null,
    oferta: ofertaEnLugares(c, lb, nombres),
    en_mente: sesion.carreras_en_mente.includes(c.id),
  }));
}

/** Mensajes de Rumbo que la acción agrega al final (después de los eventos de ranking). */
type MensajeIa = string | ({ texto: string } & Auditoria);
/** iaPregunto: la IA ya hizo una pregunta en este turno (no se agrega la pregunta fija del pendiente). */
type Efectos = { mensajesIa: MensajeIa[]; preguntarDeNuevo: boolean; iaPregunto?: boolean; redirigir?: string };

/** Historial que ve la IA en cada turno: los últimos mensajes de la fase. */
const MENSAJES_HISTORIAL = 10;

/**
 * POST /api/guia/accion: aplica la acción y devuelve el estado completo con SOLO los mensajes
 * nuevos de esta acción. Una lectura (guia_contexto) y una escritura (guia_guardar): el estado
 * de después se calcula en memoria con lo que se va a guardar, sin volver a leer.
 */
export async function ejecutarAccion(id: string, accion: Accion, reintento = false): Promise<EstadoGuia> {
  // Un mensaje escrito necesita el historial para la IA; las demás acciones, no.
  const base = await leerBase(id, accion.tipo === 'texto' ? MENSAJES_HISTORIAL : 0);
  exigirEnCurso(base.ev);
  const antes = derivar(base, base.sesion ?? sesionNueva(id), base.notas, !base.sesion, loteVacio());
  if (antes.sesion.terminada_at) throw new ErrorGuia(409, ERROR_GUIA_TERMINADA);
  const extrasAntes = calcularExtras(antes);
  if (antes.nueva) saludar(antes, extrasAntes);
  const objAntes = siguientePendiente(antes.agenda);
  const efectos: Efectos = { mensajesIa: [], preguntarDeNuevo: false };

  await aplicar(antes, extrasAntes, accion, efectos);

  const despues = despuesDelLote(antes);
  const extras = calcularExtras(despues);

  // Eventos de ranking («Salud −8») por cada familia cuyo ajuste cambió.
  const previo = new Map(rankingDe(antes).map((f) => [f.id, f.ajuste]));
  for (const f of rankingDe(despues)) {
    const dif = f.ajuste - (previo.get(f.id) ?? 0);
    if (dif) registrar(despues, 'sistema', `${f.nombre} ${dif > 0 ? '+' : '−'}${Math.abs(dif)}`);
  }
  for (const m of efectos.mensajesIa) {
    if (typeof m === 'string') registrar(despues, 'ia', m);
    else registrar(despues, 'ia', m.texto, m);
  }

  // Si cambió lo que toca preguntar, Rumbo lo pregunta (texto de respaldo mientras no haya IA).
  const objDespues = siguientePendiente(despues.agenda);
  const cambioFase = despues.sesion.fase_actual !== antes.sesion.fase_actual;
  const cambio = efectos.preguntarDeNuevo || cambioFase || claveObjetivo(objDespues) !== claveObjetivo(objAntes);
  if (!despues.sesion.terminada_at && cambio && !efectos.iaPregunto) {
    registrar(despues, 'ia', preguntaDe(objDespues, contextoTextos(despues, extras)), { objetivo_turno: objDespues });
  }

  const g = await guardar(id, despues.lote);
  if (antes.nueva && !g.sesion_creada) {
    // Otra pestaña creó la sesión a la vez: no se guardó nada; se repite sobre la suya.
    if (reintento) throw new Error('guia_sesion: no se pudo crear ni leer');
    return ejecutarAccion(id, accion, true);
  }
  // Las notas nuevas llevan la hora con que quedaron guardadas.
  const fechas = new Map(g.notas.map((n) => [n.id, n.created_at]));
  for (const n of despues.notas) n.created_at = fechas.get(n.id) ?? n.created_at;

  const estado = armar(despues, extras, mensajesGuardados(despues.lote, g));
  return efectos.redirigir ? { ...estado, redirigir: efectos.redirigir } : estado;
}

/** Candidatas de la fase 3: de las familias más altas del ranking final, ofertadas en sus lugares. */
function candidatasDe(ctx: Contexto): Candidata[] {
  const propias = new Map<string, number>();
  const deFamilia = new Map<string, number>();
  for (const t of ctx.base.tarjetas) {
    if (t.carrera_id) propias.set(t.carrera_id, (propias.get(t.carrera_id) ?? 0) + 1);
    else deFamilia.set(t.familia_id, (deFamilia.get(t.familia_id) ?? 0) + 1);
  }
  return candidatasSugerencia({
    catalogo: ctx.cat.lista,
    ranking: rankingDe(ctx),
    lugares: lugaresDeBusqueda(ctx.sesion),
    nombresLugar: Object.fromEntries(ctx.geo.departamentos.map((d) => [d.codigo, d.nombre])),
    excluir: focosFase2(ctx.agenda),
    tarjetasDe: (c, f) => Math.min(6, propias.get(c) ?? deFamilia.get(f) ?? 0),
  });
}

// ---------------------------------------------------------------------
// IA (secciones 9 y 10): una llamada y, si no pasa el validador, un reintento con los fallos
// ---------------------------------------------------------------------
type ResultadoIa<T> = { valor: T | null; llamadas: number; json: unknown; validacion: Record<string, unknown> };

async function pedirIa<T>(
  sistema: string,
  entrada: unknown,
  esquema: object,
  validar: (json: unknown) => { fallos: string[]; valor: T | null },
  op: { que: string; timeoutMs?: number },
): Promise<ResultadoIa<T>> {
  const turnos: Turno[] = [{ rol: 'user', texto: JSON.stringify(entrada) }];
  const intentos: Record<string, unknown>[] = [];
  const modelo = process.env.GEMINI_MODEL;
  let json: unknown = null;
  for (let i = 0; i < 2; i++) {
    const r = await llamarGemini({ sistema, turnos, esquema, timeoutMs: op.timeoutMs });
    if (!r.ok) {
      intentos.push({ ms: r.ms, error: r.error });
      // Reintentar tras un timeout duplicaría la espera del alumno.
      if (r.error.startsWith('timeout')) break;
      continue;
    }
    json = r.json;
    const v = validar(r.json);
    intentos.push({ ms: r.ms, tokens: r.tokens, fallos: v.fallos });
    if (!v.fallos.length && v.valor) return { valor: v.valor, llamadas: intentos.length, json, validacion: { modelo, intentos } };
    turnos.push(
      { rol: 'model', texto: r.texto },
      { rol: 'user', texto: `Tu respuesta no pasó la validación:\n- ${v.fallos.join('\n- ')}\nCorrígela y responde de nuevo con el mismo formato.` },
    );
  }
  if (intentos.length) console.warn(`IA (${op.que}) sin respuesta válida`, JSON.stringify(intentos).slice(0, 500));
  return { valor: null, llamadas: intentos.length, json, validacion: { modelo, intentos, respaldo: true } };
}

/** Lo que la IA sabe del alumno (entrada del turno y de las sugerencias, sección 9). */
function contextoAlumno(ctx: Contexto, t: ContextoTextos) {
  const { sesion } = ctx;
  const prov = sesion.residencia_provincia ? ctx.geo.provPorCodigo.get(sesion.residencia_provincia) : undefined;
  const objeto = (n: FilaNota) =>
    n.tipo === 'lugar'
      ? nombreDep(ctx, n.departamento?.trim() ?? '')
      : n.tipo === 'motivo_carrera'
        ? nombreCarrera(ctx, n.carrera_id ?? '')
        : n.tipo === 'presion'
          ? n.presion
          : n.tipo === 'reaccion'
            ? `tarjeta «${t.tarjetas[n.tarjeta_id ?? ''] ?? ''}» de ${nombreCarrera(ctx, n.carrera_id ?? '')}`
            : n.eje;
  return {
    grupo: ctx.ev.grupo,
    perfil: { holland: codigoHolland(ctx.ev.inicial).join(''), dimensiones: ctx.ev.inicial },
    ranking: rankingDe(ctx).map((f) => ({ familia: f.id, nombre: f.nombre, base: f.base, ajuste: f.ajuste })),
    residencia: prov ? { departamento: nombreDep(ctx, prov.departamento_codigo), provincia: prov.nombre } : null,
    lugares: sesion.lugares_estudio.map((d) => {
      const tr = ctx.trayectos[d];
      return { codigo: d, nombre: nombreDep(ctx, d), horas: tr ? `${horasTexto(tr)} (estimado)` : null, frecuencia: tr ? frecuenciaVisitas(tr) : null };
    }),
    carreras_en_mente: sesion.carreras_en_mente.map((c) => ({ id: c, nombre: nombreCarrera(ctx, c) })),
    presiones: sesion.presiones,
    notas_activas: ctx.notas.map((n) => ({
      tipo: n.tipo,
      id_objeto: n.departamento?.trim() || n.tarjeta_id || n.carrera_id || n.presion || n.eje,
      objeto: objeto(n),
      valor: n.valor,
      resumen: n.resumen,
      origen: n.origen,
    })),
  };
}

const MAX_HECHOS_TURNO = 30;
/** Fase 5: universidades por opción que ve la IA en cada turno. */
const MAX_UNIVERSIDADES_IA = 5;
type HechoPermitido = { id: string; atributo: string; entidad: string; texto_corto: string };

/** Hechos permitidos del turno (máx. 30, sección 8): trayectos, datos del foco y de sus carreras, oferta. */
function hechosPermitidos(ctx: Contexto, extras: Extras): HechoPermitido[] {
  const { sesion } = ctx;
  const r: HechoPermitido[] = [];
  const agregar = (h: HechoPermitido) => !r.some((x) => x.id === h.id) && r.push(h);
  const prov = sesion.residencia_provincia;
  const provNombre = prov ? (ctx.geo.provPorCodigo.get(prov)?.nombre ?? prov) : '';
  const lb = lugaresDeBusqueda(sesion);
  for (const d of lb) {
    const tr = ctx.trayectos[d];
    if (prov && tr) agregar({ id: `tray:${prov}-${d}`, atributo: 'trayecto', entidad: `${provNombre} → ${nombreDep(ctx, d)}`, texto_corto: `${horasTexto(tr)} (estimado)` });
  }
  const foco = sesion.fase_actual >= 2 ? focoVigente(ctx.agenda) : null;
  const { porId, deCarrera } = ctx.base.hechos;
  const deHecho = (id: string, entidad: string) => {
    const h = porId.get(id);
    if (h) agregar({ id: h.id, atributo: h.atributo_clave, entidad, texto_corto: h.texto_corto });
  };
  if (foco) {
    const nombre = nombreCarrera(ctx, foco);
    for (const d of [extras.datos?.duracion, extras.datos?.despues_de_egresar, extras.datos?.ingreso_egresados]) {
      for (const id of d?.hecho_ids ?? []) deHecho(id, nombre);
    }
    const tarjetas = new Map(ctx.tarjetas.map((x) => [x.id, x]));
    for (const ta of tarjetasDelFoco(foco, ctx.agenda).slice(0, 6)) for (const h of tarjetas.get(ta.id)?.hechos ?? []) deHecho(h, nombre);
  }
  // En la fase 4 se conversa sobre las finalistas: sus datos de la balanza van primero.
  const enBalanza = sesion.fase_actual >= 4;
  if (enBalanza) {
    for (const f of balanzaDe(ctx).filas) for (const d of Object.values(f.datos)) for (const id of d?.hecho_ids ?? []) deHecho(id, f.carrera.nombre);
  }
  const carreras = enBalanza ? finalistasVigentes(ctx.agenda) : unicos([...(foco ? [foco] : []), ...sesion.carreras_en_mente]);
  for (const c of carreras) for (const h of deCarrera.get(c) ?? []) deHecho(h.id, nombreCarrera(ctx, c));
  const nombres = Object.fromEntries(ctx.geo.departamentos.map((d) => [d.codigo, d.nombre]));
  for (const c of carreras) {
    const cat = ctx.cat.porId.get(c);
    if (!cat) continue;
    for (const o of ofertaEnLugares(cat, lb, nombres)) {
      agregar({
        id: `oferta:${c}:${o.departamento}`,
        atributo: 'oferta',
        entidad: `${cat.nombre} en ${o.nombre}`,
        texto_corto: `${o.universidades} ${o.universidades === 1 ? 'universidad licenciada' : 'universidades licenciadas'} (SUNEDU)`,
      });
    }
  }
  return r.slice(0, MAX_HECHOS_TURNO);
}

/** Entrada del turno (sección 9) y lo que el validador permite. */
function entradaTurno(ctx: Contexto, extras: Extras, objetivo: Objetivo, texto: string, t: ContextoTextos) {
  const { sesion, agenda } = ctx;
  const fase = Math.min(sesion.fase_actual, 5);
  const alumno = contextoAlumno(ctx, t);
  const foco = fase >= 2 && fase <= 3 ? focoVigente(agenda) : null;
  const tarjetas = new Map(ctx.tarjetas.map((x) => [x.id, x]));
  const reaccion = (id: string) => ctx.notas.find((n) => n.tipo === 'reaccion' && n.tarjeta_id === id);
  const hechos = hechosPermitidos(ctx, extras);
  const eleccion = eleccionVigente(agenda);
  const planB = planBVigente(agenda);
  const filas = fase === 4 ? balanzaDe(ctx).filas : [];
  const planCalc = fase === 5 ? planDe(ctx) : null;
  const plan = planCalc
    ? {
        opciones: planCalc.opciones.map((o) => ({
          rol: o.rol === 'primera' ? 'primera opción' : 'plan B',
          carrera: o.carrera.nombre,
          universidad_elegida: o.ofertas.find((x) => x.oferta_id === o.elegida)?.universidad ?? null,
          // La elegida y hasta 4 más: con todas (a veces 20 o más), la entrada pasa el timeout de la IA.
          total_universidades: o.ofertas.length,
          universidades: [...o.ofertas.filter((x) => x.oferta_id === o.elegida), ...o.ofertas.filter((x) => x.oferta_id !== o.elegida)]
            .slice(0, MAX_UNIVERSIDADES_IA)
            .map((x) => ({
              nombre: x.universidad,
              gestion: x.gestion === 'publica' ? 'pública' : 'privada',
              lugar: x.departamento_nombre,
              duracion: x.duracion ?? 'Sin dato verificado',
              pension: x.pension ?? (x.gestion === 'publica' ? 'Pública: enseñanza gratuita por ley' : 'Sin dato verificado'),
              admision: x.admision ?? 'Sin dato verificado',
              viaje: x.trayecto ? `${x.trayecto.horas_texto} (estimado)` : null,
            })),
        })),
        pasos: planCalc.pasos.map((x) => x.texto),
        primer_paso: sesion.primer_paso,
      }
    : undefined;
  const textoDato = (d: DatoClave | null) => (d ? `${d.texto} (${d.fuente})` : 'Sin dato verificado');
  const balanza =
    fase === 4
      ? {
          prioridades: sesion.prioridades.map((c) => NOMBRE_CRITERIO[c]),
          primera_opcion: eleccion ? nombreCarrera(ctx, eleccion) : null,
          plan_b: planB ? nombreCarrera(ctx, planB) : null,
          finalistas: filas.map((f) => ({
            id: f.carrera.id,
            nombre: f.carrera.nombre,
            familia: f.carrera.familia,
            puesto_de_su_familia: f.familia_puesto,
            duracion: textoDato(f.datos.duracion),
            ingreso_egresados: textoDato(f.datos.ingreso),
            pension: textoDato(f.datos.pension),
            admision: textoDato(f.datos.admision),
            lugar_mas_cercano: f.cercania
              ? { nombre: f.cercania.nombre, viaje: f.cercania.trayecto ? `${f.cercania.trayecto.horas_texto} (estimado)` : null, frecuencia: f.cercania.trayecto?.frecuencia ?? null }
              : null,
            reacciones: f.reacciones,
            motivo: f.motivo,
            porques: f.porques,
            destaca_en: f.destaca.map((c) => NOMBRE_CRITERIO[c]),
          })),
        }
      : undefined;
  const entrada = {
    fase,
    ...alumno,
    familias: fase === 1 ? ctx.rankingTest.map((f) => ({ id: f.id, nombre: f.nombre, descripcion: f.descripcion })) : undefined,
    foco: foco ? { id: foco, nombre: nombreCarrera(ctx, foco), familia: nombreFamilia(ctx, agenda.familiaDeCarrera[foco] ?? null) } : null,
    tarjetas_foco: foco
      ? tarjetasDelFoco(foco, agenda)
          .slice(0, 6)
          .map((x) => {
            const fila = tarjetas.get(x.id);
            const r = reaccion(x.id);
            return { id: x.id, tipo: x.tipo, titulo: fila?.titulo, texto: fila?.texto, reaccion: r?.valor ?? null, porque: r?.resumen ?? null };
          })
      : [],
    sugeridas: fase === 3 ? (sesion.sugeridas ?? []).map((s) => ({ id: s.carrera_id, nombre: nombreCarrera(ctx, s.carrera_id), razon: s.razon })) : undefined,
    finalistas: fase === 3 ? finalistasVigentes(agenda).map((c) => nombreCarrera(ctx, c)) : undefined,
    balanza,
    plan,
    objetivo_turno: {
      ...objetivo,
      etiqueta: etiquetaPendiente(objetivo, t),
      pregunta_de_referencia: preguntaDe(objetivo, t),
      nota_esperada: notaEsperada(objetivo),
    },
    valores_eje: VALORES_EJE,
    hechos_permitidos: hechos,
    historial: ctx.base.mensajes
      .filter((m) => m.fase === sesion.fase_actual)
      .slice(-MENSAJES_HISTORIAL)
      .map((m) => ({ rol: m.rol, texto: m.texto })),
    mensaje_participante: texto,
  };
  const permisos: PermisosTurno = {
    mensajeParticipante: texto,
    hechos: Object.fromEntries(hechos.map((h) => [h.id, h.texto_corto])),
    otrosNumeros: [
      ...Object.values(ctx.ev.inicial).map(String),
      ...alumno.ranking.flatMap((f) => [String(f.base), String(f.ajuste), String(f.base + f.ajuste)]),
      ...alumno.lugares.map((l) => l.horas ?? ''),
      // Fase 5: lo que muestra el plan.
      ...(planCalc
        ? [
            ...planCalc.pasos.map((x) => x.texto),
            ...planCalc.opciones.flatMap((o) => [String(o.ofertas.length), ...o.ofertas.flatMap((x) => [x.duracion ?? '', x.pension ?? '', x.trayecto?.horas_texto ?? ''])]),
          ]
        : []),
      // Fase 4: lo que muestra la balanza (rangos armados con varios hechos, puestos y conteos).
      ...filas.flatMap((f) => [
        ...Object.values(f.datos).map((d) => d?.texto ?? ''),
        f.cercania?.trayecto?.horas_texto ?? '',
        String(f.familia_puesto ?? ''),
        ...Object.values(f.reacciones).map(String),
      ]),
    ],
    lugares: sesion.lugares_estudio,
    carrerasEnMente: sesion.carreras_en_mente,
    presiones: sesion.presiones.filter((p) => p !== 'nada'),
    tarjetasConReaccion: ctx.notas.filter((n) => n.tipo === 'reaccion' && n.tarjeta_id).map((n) => n.tarjeta_id!),
    eleccion,
  };
  return { entrada, permisos };
}

/** Guarda una nota que registró la IA (ya validada). Lo que el alumno corrigió no se pisa. */
function notaDeIa(ctx: Contexto, n: NotaIa, mensajeId: string, t: ContextoTextos) {
  const ultima = (f: (x: FilaNota) => boolean) => ctx.notas.filter(f).at(-1) ?? null;
  const base = { resumen: n.resumen, cita: n.cita, origen: 'ia' as const };
  const evento = (texto: string) => registrar(ctx, 'sistema', texto);
  switch (n.tipo) {
    case 'lugar': {
      const previa = ultima((x) => x.tipo === 'lugar' && x.departamento?.trim() === n.departamento);
      if (previa?.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'lugar', departamento: n.departamento!, valor: n.valor! }, previa, mensajeId);
      evento(`Anotado en ${nombreDep(ctx, n.departamento!)}: cómo te sientes con la distancia`);
      return;
    }
    case 'motivo_carrera': {
      const previa = ultima((x) => x.tipo === 'motivo_carrera' && x.carrera_id === n.carrera_id);
      if (previa?.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'motivo_carrera', carrera_id: n.carrera_id! }, previa, mensajeId);
      evento(`Anotado: por qué ${nombreCarrera(ctx, n.carrera_id!)}`);
      return;
    }
    case 'presion': {
      const previa = ultima((x) => x.tipo === 'presion' && x.presion === n.presion);
      if (previa?.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'presion', presion: n.presion! }, previa, mensajeId);
      evento(`Anotado en «Lo que te presiona»: ${(ETIQUETA_PRESION[n.presion!] ?? n.presion!).toLocaleLowerCase('es')}`);
      return;
    }
    case 'porque': {
      // El porqué es una versión nueva de la nota reaccion, con el mismo valor.
      const previa = ultima((x) => x.tipo === 'reaccion' && x.tarjeta_id === n.tarjeta_id);
      if (!previa || previa.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'reaccion', tarjeta_id: previa.tarjeta_id, carrera_id: previa.carrera_id, valor: previa.valor }, previa, mensajeId);
      evento(`Anotado tu porqué de «${t.tarjetas[n.tarjeta_id!] ?? ''}»`);
      return;
    }
    case 'eje': {
      const previa = ultima((x) => x.tipo === 'eje' && x.eje === n.eje);
      if (previa?.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'eje', eje: n.eje!, valor: n.valor! }, previa, mensajeId);
      evento(`Anotado en «Lo que te importa»: ${NOMBRE_EJE[n.eje as Eje].toLocaleLowerCase('es')}`);
      return;
    }
    case 'eleccion': {
      const previa = ultima((x) => x.tipo === 'eleccion' && x.carrera_id === n.carrera_id);
      if (previa?.origen === 'participante') return;
      guardarNota(ctx, { ...base, tipo: 'eleccion', carrera_id: n.carrera_id! }, previa, mensajeId);
      evento(`Anotado: por qué ${nombreCarrera(ctx, n.carrera_id!)} es tu primera opción`);
      return;
    }
  }
}

/** Las sugeridas tienen respaldo por regla: no se hace esperar al alumno más que esto. */
const TIMEOUT_SUGERIDAS = 8000;

const SIN_IA = 'Por ahora no puedo leer mensajes escritos. Sigamos con las respuestas sugeridas y los controles del centro.';
const SIN_LLAMADAS = 'Ya conversamos bastante por escrito. Desde aquí seguimos con las respuestas sugeridas y los controles del centro.';
const IA_FALLO = 'Perdona, ahora no pude responderte bien. Sigamos por aquí:';

/** Un mensaje escrito en el chat: la IA responde y registra notas; sin IA, texto de respaldo. */
async function turno(ctx: Contexto, extras: Extras, texto: string, ef: Efectos) {
  const objetivo = siguientePendiente(ctx.agenda);
  const msg = registrar(ctx, 'participante', texto, { objetivo_turno: objetivo });
  const ia = estadoIa(ctx.sesion);
  if (!ia.disponible) {
    ef.mensajesIa.push(iaConfigurada() ? SIN_LLAMADAS : SIN_IA);
    ef.preguntarDeNuevo = true;
    return;
  }
  const t = contextoTextos(ctx, extras);
  const { entrada, permisos } = entradaTurno(ctx, extras, objetivo, texto, t);
  let descartadas: unknown[] = [];
  const r = await pedirIa<SalidaTurno>(sistemaTurno(ctx.sesion.fase_actual), entrada, ESQUEMA_TURNO, (json) => {
    const v = validarTurno(json, permisos);
    descartadas = v.descartadas;
    return { fallos: v.fallos, valor: v.salida };
  }, { que: 'turno' });
  ctx.lote.llamadas_ia += r.llamadas;
  const auditoria = { respuesta_json: r.json, validacion: { ...r.validacion, notas_descartadas: descartadas } };
  if (!r.valor) {
    registrar(ctx, 'ia', IA_FALLO, { objetivo_turno: objetivo, ...auditoria });
    ef.preguntarDeNuevo = true;
    return;
  }
  if (r.valor.alerta_bienestar) {
    registrar(ctx, 'ia', MENSAJE_BIENESTAR, { objetivo_turno: objetivo, ...auditoria });
    return;
  }
  registrar(ctx, 'ia', r.valor.mensaje, { objetivo_turno: objetivo, hechos_usados: r.valor.hechos_usados, ...auditoria });
  ef.iaPregunto = r.valor.mensaje.includes('?');
  for (const n of r.valor.notas) notaDeIa(ctx, n, msg, t);
}

/**
 * Las 2–3 carreras que Rumbo sugiere al entrar a la fase 3: la IA elige entre las candidatas
 * con lo que el alumno dijo; sin IA (o si no pasa el validador), la regla.
 */
async function elegirSugeridas(ctx: Contexto, extras: Extras): Promise<{ sugeridas: CarreraSugerida[]; auditoria?: Auditoria }> {
  const candidatas = candidatasDe(ctx);
  if (!candidatas.length) return { sugeridas: [] };
  if (!estadoIa(ctx.sesion).disponible) return { sugeridas: sugerirPorRegla(candidatas) };
  const entrada = {
    ...contextoAlumno(ctx, contextoTextos(ctx, extras)),
    carreras_revisadas: focosFase2(ctx.agenda).map((c) => nombreCarrera(ctx, c)),
    candidatas: candidatas.map((c) => ({ id: c.id, nombre: c.nombre, familia: c.familia, donde: c.oferta.map((o) => o.nombre), tiene_tarjetas: c.tarjetas > 0 })),
  };
  const ids = candidatas.map((c) => c.id);
  const r = await pedirIa<CarreraSugerida[]>(SISTEMA_SUGERIR, entrada, ESQUEMA_SUGERIR, (json) => {
    const v = validarSugerencias(json, ids);
    return { fallos: v.fallos, valor: v.fallos.length ? null : v.sugeridas };
  }, { que: 'sugeridas', timeoutMs: TIMEOUT_SUGERIDAS });
  ctx.lote.llamadas_ia += r.llamadas;
  return { sugeridas: r.valor ?? sugerirPorRegla(candidatas), auditoria: { respuesta_json: r.json, validacion: r.validacion } };
}

const faltanError = (mensaje: string, a: Avance, t: ContextoTextos) => new ErrorGuia(400, mensaje, { faltan: vistaAvance(a, t).faltan });

async function aplicar(ctx: Contexto, extras: Extras, a: Accion, ef: Efectos): Promise<void> {
  const { sesion, agenda } = ctx;
  const evento = (texto: string, fase?: number) => registrar(ctx, 'sistema', texto, { accion: a as unknown as Record<string, unknown>, fase });
  const activasDe = (f: (n: FilaNota) => boolean) => ctx.notas.filter(f);

  switch (a.tipo) {
    case 'residencia': {
      const prov = ctx.geo.provPorCodigo.get(a.provincia);
      if (!prov) throw new ErrorGuia(404, 'No encontramos esa provincia.');
      const cambia = sesion.residencia_provincia !== a.provincia;
      actualizarSesion(ctx, { residencia_provincia: a.provincia });
      // Con otra residencia cambian todos los trayectos: lo que dijo de la lejanía ya no aplica.
      if (cambia) desactivar(ctx, activasDe((n) => n.tipo === 'lugar').map((n) => n.id));
      evento(`Vives en ${prov.nombre}, ${nombreDep(ctx, prov.departamento_codigo)}`);
      return;
    }
    case 'agregar_lugar': {
      const dep = ctx.geo.depPorCodigo.get(a.departamento);
      if (!dep) throw new ErrorGuia(404, 'No encontramos ese departamento.');
      if (!sesion.residencia_provincia) throw new ErrorGuia(400, 'Primero indica en qué departamento y provincia vive tu familia.');
      if (sesion.lugares_estudio.includes(a.departamento)) throw new ErrorGuia(400, `${dep.nombre} ya está entre tus lugares.`);
      if (sesion.lugares_estudio.length >= MAX_LUGARES) {
        throw new ErrorGuia(400, `Puedes elegir hasta ${MAX_LUGARES} lugares. Quita uno para añadir otro.`);
      }
      // El check lugares_o_no_sabe exige apagar «Todavía no sé» en la misma operación.
      actualizarSesion(ctx, { lugares_estudio: [...sesion.lugares_estudio, a.departamento], lugares_no_sabe: false });
      evento(`Añadiste ${dep.nombre} a tus lugares`);
      return;
    }
    case 'quitar_lugar': {
      if (!sesion.lugares_estudio.includes(a.departamento)) {
        throw new ErrorGuia(400, `${nombreDep(ctx, a.departamento)} no está entre tus lugares.`);
      }
      actualizarSesion(ctx, { lugares_estudio: sesion.lugares_estudio.filter((d) => d !== a.departamento) });
      desactivar(ctx, activasDe((n) => n.tipo === 'lugar' && n.departamento?.trim() === a.departamento).map((n) => n.id));
      evento(`Quitaste ${nombreDep(ctx, a.departamento)} de tus lugares`);
      return;
    }
    case 'lugares_no_sabe': {
      if (a.valor && sesion.lugares_estudio.length) {
        throw new ErrorGuia(400, 'Para marcar «Todavía no sé», primero quita los lugares que ya elegiste.');
      }
      actualizarSesion(ctx, { lugares_no_sabe: a.valor });
      const res = ctx.sesion.residencia_provincia ? ctx.geo.provPorCodigo.get(ctx.sesion.residencia_provincia) : undefined;
      evento(a.valor ? 'Todavía no sabes dónde estudiarías' : 'Quitaste «Todavía no sé» de tus lugares');
      if (a.valor && res) {
        ef.mensajesIa.push(
          `Está bien. Por ahora te muestro carreras de ${nombreDep(ctx, res.departamento_codigo)}. Puedes añadir lugares cuando quieras.`,
        );
      }
      return;
    }
    case 'agregar_carrera': {
      const c = ctx.cat.porId.get(a.carrera_id);
      if (!c) throw new ErrorGuia(404, 'No encontramos esa carrera en el catálogo.');
      if (sesion.carreras_en_mente.includes(c.id)) throw new ErrorGuia(400, `${c.nombre} ya está entre tus carreras.`);
      if (sesion.carreras_en_mente.length >= MAX_CARRERAS_EN_MENTE) {
        throw new ErrorGuia(400, `Puedes tener hasta ${MAX_CARRERAS_EN_MENTE} carreras en mente. Quita una para añadir otra.`);
      }
      // El check carreras_o_no_sabe exige apagar «Todavía no sé» en la misma operación.
      actualizarSesion(ctx, { carreras_en_mente: [...sesion.carreras_en_mente, c.id], no_sabe_carreras: false });
      evento(`Añadiste ${c.nombre} a tus carreras`);
      return;
    }
    case 'quitar_carrera': {
      if (!sesion.carreras_en_mente.includes(a.carrera_id)) {
        throw new ErrorGuia(400, `${nombreCarrera(ctx, a.carrera_id)} no está entre tus carreras.`);
      }
      const restantes = sesion.carreras_en_mente.filter((c) => c !== a.carrera_id);
      // Sus notas: el motivo y las reacciones hechas desde esta carrera, salvo las de
      // tarjetas que sigue mostrando otro foco (una tarjeta de familia compartida o una
      // carrera que también es sugerida). Si deja de ser candidata, sale de la balanza.
      const nuevoEstado: EstadoAgenda = { ...agenda, carreras_en_mente: restantes };
      const siguenFoco = new Set(todosLosFocos(nuevoEstado));
      actualizarSesion(ctx, {
        carreras_en_mente: restantes,
        ...(sesion.foco_actual === a.carrera_id && !siguenFoco.has(a.carrera_id) ? { foco_actual: null } : {}),
        ...(siguenFoco.has(a.carrera_id) ? {} : { finalistas: sesion.finalistas.filter((c) => c !== a.carrera_id) }),
      });
      const siguenVisibles = new Set([...siguenFoco].flatMap((f) => tarjetasDelFoco(f, nuevoEstado).slice(0, 6).map((t) => t.id)));
      desactivar(ctx, 
        activasDe(
          (n) =>
            n.carrera_id === a.carrera_id &&
            (n.tipo === 'motivo_carrera' || (n.tipo === 'reaccion' && !siguenVisibles.has(n.tarjeta_id ?? ''))),
        ).map((n) => n.id),
      );
      evento(`Quitaste ${nombreCarrera(ctx, a.carrera_id)} de tus carreras`);
      return;
    }
    case 'no_sabe_carreras': {
      if (a.valor && sesion.carreras_en_mente.length) {
        throw new ErrorGuia(400, 'Para marcar «Todavía no sé», primero quita las carreras que ya elegiste.');
      }
      actualizarSesion(ctx, { no_sabe_carreras: a.valor });
      evento(a.valor ? 'Todavía no sabes qué carreras te interesan' : 'Quitaste «Todavía no sé» de tus carreras');
      if (a.valor) {
        ef.mensajesIa.push('No pasa nada. Mira las familias más afines y añade una o dos que te den curiosidad; no es un compromiso.');
      }
      return;
    }
    case 'presiones': {
      const quitadas = sesion.presiones.filter((p) => !a.lista.includes(p));
      actualizarSesion(ctx, { presiones: a.lista });
      desactivar(ctx, activasDe((n) => n.tipo === 'presion' && ((quitadas as string[]).includes(n.presion ?? "") || a.lista.includes('nada'))).map((n) => n.id));
      const conNota = a.lista.filter((p) => p !== 'nada');
      evento(
        a.lista.includes('nada')
          ? 'Marcaste que nada en especial te presiona'
          : conNota.length
            ? `Te presiona: ${lista(conNota.map((p) => ETIQUETA_PRESION[p].toLocaleLowerCase('es')))}`
            : 'Quitaste lo que te presionaba',
      );
      return;
    }
    case 'cambiar_foco': {
      if (!focosDeFase(agenda).includes(a.carrera_id)) {
        throw new ErrorGuia(400, `Esa carrera no está entre las que revisas en la fase ${sesion.fase_actual >= 3 ? 3 : 2}.`);
      }
      actualizarSesion(ctx, { foco_actual: a.carrera_id });
      evento(`Ahora ves ${nombreCarrera(ctx, a.carrera_id)}`);
      return;
    }
    case 'reaccion': {
      if (!(VALORES_REACCION as readonly string[]).includes(a.valor)) {
        throw new ErrorGuia(400, 'Elige una reacción: me entusiasma, lo aceptaría o me desanimaría.');
      }
      // Se acepta cualquiera de las 6 tarjetas del foco (las opcionales también suman al puntaje).
      const focos = todosLosFocos(agenda).filter((f) => tarjetasDelFoco(f, agenda).slice(0, 6).some((t) => t.id === a.tarjeta_id));
      if (!focos.length) throw new ErrorGuia(404, 'Esa tarjeta no está entre las de tus carreras.');
      if (a.carrera_id && !focos.includes(a.carrera_id)) throw new ErrorGuia(400, 'Esa tarjeta no es de esa carrera.');
      const vigente = focoVigente(agenda);
      const carrera = a.carrera_id ?? (vigente && focos.includes(vigente) ? vigente : focos[0]);
      const titulo = ctx.tarjetas.find((t) => t.id === a.tarjeta_id)?.titulo ?? '';
      const previa = activasDe((n) => n.tipo === 'reaccion' && n.tarjeta_id === a.tarjeta_id).at(-1) ?? null;
      const msg = evento(`Reaccionaste a «${titulo}»: ${ETIQUETA_REACCION[a.valor as ValorReaccion]}`);
      // Con la misma reacción no hay versión nueva; con otra, el porqué se vuelve a preguntar.
      if (!previa || previa.valor !== a.valor) {
        guardarNota(ctx, { tipo: 'reaccion', tarjeta_id: a.tarjeta_id, carrera_id: carrera, valor: a.valor, origen: 'ia' }, previa, msg);
      }
      if (sesion.foco_actual !== carrera && sesion.fase_actual >= 2) actualizarSesion(ctx, { foco_actual: carrera });
      return;
    }
    case 'editar_nota': {
      const n = ctx.notas.find((x) => x.id === a.nota_id);
      if (!n) {
        const { data, error } = await db.from('nota_alumno').select('id, activa').eq('id', a.nota_id).eq('evaluacion_id', ctx.id).maybeSingle();
        falla('nota_alumno', error);
        if (data) throw new ErrorGuia(409, 'Esa nota ya fue reemplazada por otra versión. Recarga para ver la actual.');
        throw new ErrorGuia(404, 'No encontramos esa nota.');
      }
      let valor = n.valor;
      if (a.valor !== undefined) {
        const permitidos: readonly string[] | null =
          n.tipo === 'lugar' ? VALORES_LUGAR : n.tipo === 'reaccion' ? VALORES_REACCION : n.tipo === 'eje' ? VALORES_EJE[n.eje as Eje] : null;
        if (!permitidos) throw new ErrorGuia(400, 'Esta nota no tiene un valor que cambiar; solo puedes corregir el texto.');
        if (!permitidos.includes(a.valor)) throw new ErrorGuia(400, `El valor debe ser uno de: ${permitidos.join(', ')}.`);
        valor = a.valor;
      }
      const resumen = a.resumen ?? n.resumen;
      if (resumen === n.resumen && valor === n.valor) throw new ErrorGuia(400, 'No cambiaste nada en la nota.');
      // El primer porqué escrito en la tarjeta no corrige nada: se anota.
      const primerPorque = n.tipo === 'reaccion' && !n.resumen?.trim() && a.resumen !== undefined;
      const titulo = ctx.tarjetas.find((x) => x.id === n.tarjeta_id)?.titulo ?? '';
      const msg = evento(primerPorque ? `Anotaste tu porqué de «${titulo}»` : 'Corregiste lo que entendió Rumbo');
      guardarNota(
        ctx,
        {
          tipo: n.tipo,
          departamento: n.departamento?.trim() ?? null,
          carrera_id: n.carrera_id,
          tarjeta_id: n.tarjeta_id,
          presion: n.presion,
          eje: n.eje,
          valor,
          resumen,
          cita: n.cita,
          origen: 'participante',
        },
        n,
        msg,
      );
      return;
    }
    case 'sugerencia': {
      const objetivo = siguientePendiente(agenda);
      const t = contextoTextos(ctx, extras);
      // Solo si sigue siendo la pregunta a la que respondió: un clic viejo no se guarda en otra.
      const s = elegirSugerencia(objetivo, t, a.id, a.para);
      if (!s) throw new ErrorGuia(409, SUGERENCIA_VENCIDA);
      registrar(ctx, 'participante', s.texto, { accion: a as unknown as Record<string, unknown>, objetivo_turno: objetivo });

      if (s.efecto.tipo === 'pregunta') {
        ef.mensajesIa.push(s.efecto.respuesta);
        ef.preguntarDeNuevo = true;
        return;
      }
      if (s.efecto.tipo === 'accion') {
        const delegada: Accion | null =
          s.efecto.accion === 'lugares_no_sabe'
            ? { tipo: 'lugares_no_sabe', valor: true }
            : s.efecto.accion === 'no_sabe_carreras'
              ? { tipo: 'no_sabe_carreras', valor: true }
              : s.efecto.accion === 'ir_fase_2'
                ? { tipo: 'ir_fase', fase: 2 }
                : s.efecto.accion === 'ir_fase_3'
                  ? { tipo: 'ir_fase', fase: 3 }
                  : s.efecto.accion === 'ir_fase_4'
                    ? { tipo: 'ir_fase', fase: 4 }
                  : s.efecto.accion === 'ir_fase_5'
                    ? { tipo: 'ir_fase', fase: 5 }
                  : s.efecto.accion === 'terminar'
                  ? { tipo: 'terminar' }
                  : objetivo.tipo === 'otro_foco'
                    ? { tipo: 'cambiar_foco', carrera_id: objetivo.carrera_id }
                    : null;
        if (!delegada) throw new Error(`sugerencia ${s.id} sin acción para ${objetivo.tipo}`);
        await aplicar(ctx, extras, delegada, ef);
        return;
      }

      // Responde el pendiente: la nota lleva el resumen y el valor fijos de la sugerencia (origen 'ia').
      const { resumen, valor } = s.efecto;
      const base = { resumen, cita: s.texto, origen: 'ia' as const };
      switch (objetivo.tipo) {
        case 'lejania': {
          const previa = activasDe((n) => n.tipo === 'lugar' && n.departamento?.trim() === objetivo.departamento).at(-1) ?? null;
          const msg = evento(`Anotado en ${nombreDep(ctx, objetivo.departamento)}: cómo te sientes con la distancia`);
          guardarNota(ctx, { ...base, tipo: 'lugar', departamento: objetivo.departamento, valor }, previa, msg);
          if (valor === 'no_me_iria') {
            ef.mensajesIa.push(
              `Entendido. Si quieres, quita ${nombreDep(ctx, objetivo.departamento)} de tus lugares; también puedes dejarlo para comparar.`,
            );
          }
          return;
        }
        case 'motivo': {
          const previa = activasDe((n) => n.tipo === 'motivo_carrera' && n.carrera_id === objetivo.carrera_id).at(-1) ?? null;
          const msg = evento(`Anotado: por qué ${nombreCarrera(ctx, objetivo.carrera_id)}`);
          guardarNota(ctx, { ...base, tipo: 'motivo_carrera', carrera_id: objetivo.carrera_id }, previa, msg);
          return;
        }
        case 'presion': {
          const previa = activasDe((n) => n.tipo === 'presion' && n.presion === objetivo.presion).at(-1) ?? null;
          const msg = evento(`Anotado en «Lo que te presiona»: ${ETIQUETA_PRESION[objetivo.presion].toLocaleLowerCase('es')}`);
          guardarNota(ctx, { ...base, tipo: 'presion', presion: objetivo.presion }, previa, msg);
          return;
        }
        case 'porque': {
          const previa = activasDe((n) => n.tipo === 'reaccion' && n.tarjeta_id === objetivo.tarjeta_id).at(-1);
          if (!previa) throw new ErrorGuia(409, 'Primero elige una reacción en la tarjeta.');
          const msg = evento(`Anotado tu porqué de «${t.tarjetas[objetivo.tarjeta_id] ?? ''}»`);
          // El porqué es una versión nueva de la nota reaccion, con el mismo valor.
          guardarNota(
            ctx,
            { ...base, tipo: 'reaccion', tarjeta_id: previa.tarjeta_id, carrera_id: previa.carrera_id, valor: previa.valor },
            previa,
            msg,
          );
          return;
        }
        case 'eje': {
          const previa = activasDe((n) => n.tipo === 'eje' && n.eje === objetivo.eje).at(-1) ?? null;
          const msg = evento(`Anotado en «Lo que te importa»: ${NOMBRE_EJE[objetivo.eje].toLocaleLowerCase('es')}`);
          guardarNota(ctx, { ...base, tipo: 'eje', eje: objetivo.eje, valor }, previa, msg);
          return;
        }
        case 'porque_eleccion': {
          const previa = activasDe((n) => n.tipo === 'eleccion' && n.carrera_id === objetivo.carrera_id).at(-1) ?? null;
          const msg = evento(`Anotado: por qué ${nombreCarrera(ctx, objetivo.carrera_id)} es tu primera opción`);
          guardarNota(ctx, { ...base, tipo: 'eleccion', carrera_id: objetivo.carrera_id }, previa, msg);
          return;
        }
        case 'primer_paso': {
          // El primer paso no es una nota: va a guia_sesion.primer_paso.
          actualizarSesion(ctx, { primer_paso: resumen });
          evento(`Tu primer paso: ${resumen}`);
          return;
        }
        default:
          throw new Error(`sugerencia ${s.id} con nota para ${objetivo.tipo}`);
      }
    }
    case 'ir_fase': {
      const t = contextoTextos(ctx, extras);
      if (a.fase === 2) {
        const avance = puedeAvanzar(1, agenda);
        if (!avance.ok) throw faltanError('Antes de avanzar, completemos lo pendiente de esta fase.', avance, t);
        const primeraVez = sesion.fase_max < 2;
        actualizarSesion(ctx, { fase_actual: 2, fase_max: Math.max(sesion.fase_max, 2) });
        evento('Pasaste a la fase 2 · Conoce la realidad', 2);
        if (primeraVez) {
          const primero = focosFase2({ ...agenda, fase: 2 })[0];
          ef.mensajesIa.push(inicioFase2(primero ? nombreCarrera(ctx, primero) : null));
        }
      } else if (a.fase === 3) {
        const avance = puedeAvanzar(2, agenda);
        if (!avance.ok) throw faltanError('Antes de ver otras carreras, completemos lo pendiente de las tuyas.', avance, t);
        // Las sugeridas se calculan una sola vez, la primera vez que entra a la fase 3.
        let sugeridas = sesion.sugeridas;
        if (sugeridas === null) {
          const elegidas = await elegirSugeridas(ctx, extras);
          sugeridas = elegidas.sugeridas;
          const nombres = sugeridas.map((s) => nombreCarrera(ctx, s.carrera_id));
          const intro = sugeridas.length
            ? `Con lo que me contaste, te propongo mirar ${nombres.length === 1 ? 'una carrera' : `${nombres.length} carreras`} que no tenías en tu lista. Revisa cada una igual que las tuyas.`
            : 'Busqué otras carreras de tus familias más afines en tus lugares y no encontré ninguna más. Elige cuáles quieres poner en la balanza.';
          ef.mensajesIa.push({ texto: intro, ...elegidas.auditoria }, ...sugeridas.map((s, i) => `${nombres[i]}: ${s.razon}`));
        }
        actualizarSesion(ctx, { fase_actual: 3, fase_max: Math.max(sesion.fase_max, 3), sugeridas });
        evento(sesion.fase_actual > 3 ? 'Volviste a la fase 3 · Abre y elige' : 'Pasaste a la fase 3 · Abre y elige', 3);
      } else if (a.fase === 4) {
        if (sesion.fase_actual < 3) throw new ErrorGuia(400, 'Primero pasa a la fase 3 · Abre y elige.');
        const avance = puedeAvanzar(3, agenda);
        if (!avance.ok) throw faltanError('Antes de ponerlas en la balanza, completemos lo pendiente.', avance, t);
        const primeraVez = sesion.fase_max < 4;
        actualizarSesion(ctx, { fase_actual: 4, fase_max: Math.max(sesion.fase_max, 4), foco_actual: null });
        evento(sesion.fase_actual > 4 ? 'Volviste a la fase 4 · Pon en la balanza' : 'Pasaste a la fase 4 · Pon en la balanza', 4);
        if (primeraVez) {
          ef.mensajesIa.push(
            'Aquí tienes tus carreras lado a lado, con datos verificados y lo que me contaste de cada una. Donde no hay dato, lo verás como «Sin dato verificado».',
          );
        }
      } else if (a.fase === 5) {
        if (sesion.fase_actual < 4) throw new ErrorGuia(400, 'Primero pasa a la fase 4 · Pon en la balanza.');
        const avance = puedeAvanzar(4, agenda);
        if (!avance.ok) throw faltanError('Antes de armar tu plan, completemos lo pendiente de la balanza.', avance, t);
        const primeraVez = sesion.fase_max < 5;
        actualizarSesion(ctx, { fase_actual: 5, fase_max: Math.max(sesion.fase_max, 5) });
        evento('Pasaste a la fase 5 · Tu plan', 5);
        if (primeraVez) {
          ef.mensajesIa.push(
            'Armemos tu plan: te muestro dónde se ofrece tu primera opción en tus lugares y los pasos que te recomiendo. Lo que no está verificado, pregúntalo en la universidad.',
          );
        }
      } else {
        actualizarSesion(ctx, { fase_actual: 1 });
        evento('Volviste a la fase 1 · Punto de partida', 1);
      }
      return;
    }
    case 'texto':
      await turno(ctx, extras, a.texto, ef);
      return;
    case 'finalista': {
      if (sesion.fase_actual < 3) throw new ErrorGuia(400, 'La balanza se arma en la fase 3 · Abre y elige.');
      if (!candidatasFinalistas(agenda).includes(a.carrera_id)) {
        throw new ErrorGuia(400, 'Esa carrera no está entre las que revisaste ni entre las sugeridas.');
      }
      const actuales = finalistasVigentes(agenda);
      const nombre = nombreCarrera(ctx, a.carrera_id);
      if (a.valor) {
        if (actuales.includes(a.carrera_id)) throw new ErrorGuia(400, `${nombre} ya está en tu balanza.`);
        if (actuales.length >= MAX_FINALISTAS) {
          throw new ErrorGuia(400, `Puedes poner hasta ${MAX_FINALISTAS} carreras en la balanza. Quita una para añadir otra.`);
        }
        actualizarSesion(ctx, { finalistas: [...actuales, a.carrera_id] });
        evento(`Pusiste ${nombre} en tu balanza`);
      } else {
        if (!actuales.includes(a.carrera_id)) throw new ErrorGuia(400, `${nombre} no está en tu balanza.`);
        // Si era su primera opción o su plan B, deja de serlo.
        actualizarSesion(ctx, {
          finalistas: actuales.filter((c) => c !== a.carrera_id),
          ...(sesion.eleccion === a.carrera_id ? { eleccion: null } : {}),
          ...(sesion.plan_b === a.carrera_id ? { plan_b: null } : {}),
        });
        evento(`Quitaste ${nombre} de tu balanza`);
      }
      return;
    }
    case 'prioridades': {
      if (sesion.fase_actual < 4) throw new ErrorGuia(400, 'Lo que más te importa se marca en la fase 4 · Pon en la balanza.');
      actualizarSesion(ctx, { prioridades: a.lista });
      evento(
        a.lista.length
          ? `Lo que más te importa: ${lista(a.lista.map((c) => NOMBRE_CRITERIO[c].toLocaleLowerCase('es')))}`
          : 'Quitaste lo que más te importa',
      );
      return;
    }
    case 'elegir': {
      if (sesion.fase_actual < 4) throw new ErrorGuia(400, 'Tu primera opción se elige en la fase 4 · Pon en la balanza.');
      if (!finalistasVigentes(agenda).includes(a.carrera_id)) throw new ErrorGuia(400, 'Esa carrera no está en tu balanza.');
      const nombre = nombreCarrera(ctx, a.carrera_id);
      if (a.rol === 'primera') {
        if (eleccionVigente(agenda) === a.carrera_id) throw new ErrorGuia(400, `${nombre} ya es tu primera opción.`);
        // Si era el plan B, sube a primera y el plan B queda libre. El porqué de otra carrera ya no aplica.
        // La universidad elegida era de la primera opción anterior: queda libre.
        actualizarSesion(ctx, {
          eleccion: a.carrera_id,
          universidad: null,
          ...(sesion.plan_b === a.carrera_id ? { plan_b: null, universidad_b: null } : {}),
        });
        desactivar(ctx, activasDe((n) => n.tipo === 'eleccion' && n.carrera_id !== a.carrera_id).map((n) => n.id));
        evento(`Tu primera opción: ${nombre}`);
      } else {
        if (eleccionVigente(agenda) === a.carrera_id) throw new ErrorGuia(400, `${nombre} ya es tu primera opción; elige otra como plan B.`);
        if (planBVigente(agenda) === a.carrera_id) throw new ErrorGuia(400, `${nombre} ya es tu plan B.`);
        actualizarSesion(ctx, { plan_b: a.carrera_id, universidad_b: null });
        evento(`Tu plan B: ${nombre}`);
      }
      return;
    }
    case 'porque_eleccion': {
      const eleccion = eleccionVigente(agenda);
      if (!eleccion) throw new ErrorGuia(400, 'Primero elige tu primera opción en la balanza.');
      const previa = activasDe((n) => n.tipo === 'eleccion' && n.carrera_id === eleccion).at(-1) ?? null;
      const msg = evento(`Anotaste por qué ${nombreCarrera(ctx, eleccion)} es tu primera opción`);
      guardarNota(ctx, { tipo: 'eleccion', carrera_id: eleccion, resumen: a.resumen, origen: 'participante' }, previa, msg);
      return;
    }
    case 'universidad': {
      if (sesion.fase_actual < 5) throw new ErrorGuia(400, 'La universidad se elige en la fase 5 · Tu plan.');
      const carrera = a.rol === 'primera' ? eleccionVigente(agenda) : planBVigente(agenda);
      if (!carrera) throw new ErrorGuia(400, a.rol === 'primera' ? 'Primero elige tu primera opción.' : 'Primero elige tu plan B.');
      const oferta = ofertasPlan(ctx, carrera).find((o) => o.oferta_id === a.oferta_id);
      if (!oferta) throw new ErrorGuia(400, 'Esa universidad no ofrece esa carrera en tus lugares.');
      const actual = a.rol === 'primera' ? universidadVigente(agenda) : sesion.universidad_b;
      if (actual === a.oferta_id) throw new ErrorGuia(400, `Ya elegiste ${nombreUniversidad(oferta)}.`);
      actualizarSesion(ctx, a.rol === 'primera' ? { universidad: a.oferta_id } : { universidad_b: a.oferta_id });
      evento(`Postularías a ${nombreCarrera(ctx, carrera)} en ${nombreUniversidad(oferta)}`);
      return;
    }
    case 'primer_paso': {
      if (sesion.fase_actual < 5) throw new ErrorGuia(400, 'Tu primer paso se escribe en la fase 5 · Tu plan.');
      actualizarSesion(ctx, { primer_paso: a.texto });
      evento(`Tu primer paso: ${a.texto}`);
      return;
    }
    case 'terminar': {
      const t = contextoTextos(ctx, extras);
      if (sesion.fase_actual < 5) {
        throw faltanError('Primero pasa a la fase 5 · Tu plan.', puedeAvanzar(4, agenda), t);
      }
      const avance = puedeAvanzar(5, agenda);
      if (!avance.ok) throw faltanError('Antes de terminar, completemos lo pendiente.', avance, t);
      // guia_guardar pone terminada_at solo si sigue vacía; si no, 409 (ERROR_GUIA_TERMINADA).
      ctx.lote.terminar = true;
      evento('Terminaste la guía');
      ef.redirigir = DESTINO_ENCUESTA;
      return;
    }
  }
}
