// Tipos de las tablas y vistas de la guía (migración 0003, docs/guia-ia.md §7).
// Sin dependencias de servidor: el cliente puede importarlos.
// Las fechas llegan de Supabase como texto ISO; los numeric, como number.

// ---------------------------------------------------------------------
// Valores permitidos (los mismos que los checks de la migración)
// ---------------------------------------------------------------------
export const TIPOS_NOTA = ["lugar", "motivo_carrera", "presion", "reaccion", "eje", "eleccion"] as const;

/** Fase 4: lo que el alumno puede priorizar al comparar (el mismo check de la migración 0006). */
export const CRITERIOS = ["gusto", "afinidad", "duracion", "ingresos", "costo", "cercania"] as const;
export type Criterio = (typeof CRITERIOS)[number];
export const MAX_PRIORIDADES = 3;
export type TipoNota = (typeof TIPOS_NOTA)[number];

export const VALORES_LUGAR = ["me_animo", "lo_pensaria", "no_me_iria"] as const;
export type ValorLugar = (typeof VALORES_LUGAR)[number];

export const VALORES_REACCION = ["entusiasma", "aceptaria", "desanimaria"] as const;
export type ValorReaccion = (typeof VALORES_REACCION)[number];

/** Presiones que se pueden marcar; «nada» no genera nota. */
export const PRESIONES = ["familia", "puntaje", "dinero", "amigos", "nada"] as const;
export type Presion = (typeof PRESIONES)[number];
export type PresionConNota = Exclude<Presion, "nada">;

/** Valores del alumno por eje (§6). El perfil de la familia usa los dos polos o «mixto». */
export const VALORES_EJE = {
  estudios: ["cortos", "largos_ok", "sin_preferencia"],
  ingresos: ["estables", "altos_con_riesgo", "sin_preferencia"],
  lugar: ["cerca_familia", "dispuesto_mudarse", "sin_preferencia"],
  horario: ["predecible", "variable_ok", "sin_preferencia"],
  personas: ["personas_ok", "datos_cosas", "sin_preferencia"],
  autonomia: ["instrucciones_claras", "decidir_solo", "sin_preferencia"],
} as const;
export type Eje = keyof typeof VALORES_EJE;
export const EJES = Object.keys(VALORES_EJE) as Eje[];
export type ValorEje<E extends Eje = Eje> = (typeof VALORES_EJE)[E][number];

export const MAX_LUGARES = 3;
export const MAX_CARRERAS_EN_MENTE = 4;
export const MAX_RESUMEN_NOTA = 160;

export type TipoFuente = "oficial" | "secundaria" | "curado_equipo" | "calculado";
export type EntidadHecho = "familia" | "carrera" | "institucion" | "oferta" | "programa";
export type TipoValorAtributo = "numero" | "rango" | "texto" | "booleano" | "enum";
export type EstadoHecho = "pendiente" | "aprobado" | "rechazado" | "vencido";
export type RolMensaje = "ia" | "participante" | "sistema";
export type OrigenNota = "ia" | "participante";

// ---------------------------------------------------------------------
// Geografía
// ---------------------------------------------------------------------
export type FilaUbigeoDepartamento = {
  codigo: string; // '13'
  nombre: string;
  capital: string;
  lat: number | null;
  lon: number | null;
};

export type FilaUbigeoProvincia = {
  codigo: string; // '1306'
  departamento_codigo: string;
  nombre: string;
  capital: string;
  lat: number | null;
  lon: number | null;
};

/** Nombre del departamento en el catálogo ('LA LIBERTAD') → código INEI ('13'). */
export type FilaDepartamentoCatalogo = { nombre_catalogo: string; departamento_codigo: string };

export type FilaTrayecto = {
  origen_provincia: string;
  destino_departamento: string;
  km: number | null;
  horas: number | null;
  sin_ruta: boolean;
  metodo: string;
  fuente_id: string;
  calculado_el: string;
};

// ---------------------------------------------------------------------
// Conocimiento verificado
// ---------------------------------------------------------------------
export type FilaFuente = {
  id: string;
  clave: string;
  nombre: string;
  dominio: string | null;
  tipo: TipoFuente;
  url_base: string | null;
  activa: boolean;
};

export type FilaAtributo = {
  clave: string;
  nombre: string;
  aplica_a: EntidadHecho;
  tipo_valor: TipoValorAtributo;
  unidad: string | null;
  opciones: string[] | null;
  vigencia_dias: number | null;
  requerido: boolean;
  fuentes_permitidas: string[];
  prioridad: number;
};

export type FilaCaptura = {
  id: string;
  fuente_id: string;
  url: string;
  hash_sha256: string;
  tomado_at: string;
  texto_extraido: string | null;
};

export type FilaProgramaFinanciamiento = {
  id: string;
  clave: string;
  nombre: string;
  entidad: string;
  tipo: "beca" | "credito" | "beca_institucional";
  institucion_codigo: string | null;
  url_oficial: string | null;
  activo: boolean;
};

/** Exactamente una de las cinco columnas de entidad tiene valor. */
export type FilaHecho = {
  id: string;
  ref_externa: string | null;
  atributo_clave: string;
  familia_id: string | null;
  carrera_id: string | null;
  institucion_codigo: string | null;
  oferta_id: string | null;
  programa_id: string | null;
  valor: unknown;
  texto_corto: string;
  cita: string | null;
  fuente_id: string;
  url: string | null;
  captura_id: string | null;
  fecha_fuente: string | null;
  estado: EstadoHecho;
  creado_por: "humano" | "bot";
  verificado_por: string | null;
  verificado_el: string | null;
  vence_el: string | null;
  reemplaza_a: string | null;
  created_at: string;
};

export type FilaTarjetaRealidad = {
  id: string;
  ref_externa: string | null;
  familia_id: string;
  carrera_id: string | null;
  tipo: "duro" | "engancha";
  titulo: string;
  texto: string;
  eje: Eje | null;
  hechos: string[];
  orden: number;
  activa: boolean;
};

export type FilaTestimonio = {
  id: string;
  familia_id: string;
  carrera_id: string | null;
  anio_egreso: number | null;
  ciudad: string | null;
  sector: string | null;
  respuestas: Record<string, unknown>;
  estado: "pendiente" | "aprobado" | "rechazado";
  created_at: string;
};

// ---------------------------------------------------------------------
// Estado de la guía
// ---------------------------------------------------------------------
export type FilaGuiaSesion = {
  evaluacion_id: string;
  fase_actual: number;
  fase_max: number;
  residencia_provincia: string | null;
  lugares_estudio: string[];
  lugares_no_sabe: boolean;
  carreras_en_mente: string[];
  no_sabe_carreras: boolean;
  presiones: Presion[];
  foco_actual: string | null;
  llamadas_ia: number;
  iniciada_at: string;
  terminada_at: string | null;
  /** Fase 3 (migración 0005): null = aún no se calculan; [] = no hubo ninguna viable. */
  sugeridas: CarreraSugerida[] | null;
  /** Fase 3: carreras en la balanza, máx. 5. */
  finalistas: string[];
  /** Fase 4 (migración 0006): lo que más le importa al comparar, en orden. */
  prioridades: Criterio[];
  /** Fase 4: primera opción y plan B (dos finalistas distintas). */
  eleccion: string | null;
  plan_b: string | null;
  /** Fase 5 (migración 0007): oferta a la que postularía su primera opción y su plan B, y su primer paso. */
  universidad: string | null;
  universidad_b: string | null;
  primer_paso: string | null;
};

/** Una carrera sugerida en la fase 3 con su razón (de la IA o de la regla del servidor). */
export type CarreraSugerida = { carrera_id: string; razon: string; origen: "ia" | "regla" };

export type FilaMensajeGuia = {
  id: string;
  evaluacion_id: string;
  fase: number;
  rol: RolMensaje;
  texto: string;
  objetivo_turno: Record<string, unknown> | null;
  accion: Record<string, unknown> | null;
  hechos_usados: string[];
  respuesta_json: unknown;
  validacion: unknown;
  created_at: string;
};

type BaseNota = {
  id: string;
  evaluacion_id: string;
  resumen: string | null;
  cita: string | null;
  origen: OrigenNota;
  activa: boolean;
  reemplaza_a: string | null;
  mensaje_id: string | null;
  created_at: string;
};
type SinObjeto = { departamento: null; carrera_id: null; tarjeta_id: null; presion: null; eje: null };

/** Una fila de nota_alumno; el tipo decide qué columnas de objeto y valor se usan. */
export type FilaNotaAlumno = BaseNota &
  (
    | (Omit<SinObjeto, "departamento"> & { tipo: "lugar"; departamento: string; valor: ValorLugar })
    | (Omit<SinObjeto, "carrera_id"> & { tipo: "motivo_carrera"; carrera_id: string; valor: null })
    | (Omit<SinObjeto, "presion"> & { tipo: "presion"; presion: PresionConNota; valor: null })
    | (Omit<SinObjeto, "carrera_id" | "tarjeta_id"> & {
        tipo: "reaccion";
        carrera_id: string;
        tarjeta_id: string;
        valor: ValorReaccion;
      })
    | (Omit<SinObjeto, "eje"> & { tipo: "eje"; eje: Eje; valor: ValorEje })
    | (Omit<SinObjeto, "carrera_id"> & { tipo: "eleccion"; carrera_id: string; valor: null })
  );

// ---------------------------------------------------------------------
// Vistas
// ---------------------------------------------------------------------
export type FilaHechoVigente = {
  id: string;
  ref_externa: string | null;
  atributo_clave: string;
  atributo: string;
  entidad_tipo: EntidadHecho;
  entidad_id: string;
  familia_id: string | null;
  carrera_id: string | null;
  institucion_codigo: string | null;
  oferta_id: string | null;
  programa_id: string | null;
  valor: unknown;
  texto_corto: string;
  cita: string | null;
  url: string | null;
  fecha_fuente: string | null;
  vence_el: string | null;
  verificado_el: string | null;
  fuente_clave: string;
  fuente_nombre: string;
  fuente_tipo: TipoFuente;
};

export type FilaVacio = {
  atributo_clave: string;
  atributo: string;
  entidad_tipo: EntidadHecho;
  entidad_id: string;
  entidad_nombre: string;
  prioridad: number;
};

export type FilaOfertaPorDepartamento = {
  carrera_id: string;
  carrera: string;
  familia_id: string | null;
  departamento_codigo: string | null; // null si falta en departamento_catalogo
  departamento_catalogo: string; // 'LA LIBERTAD'
  universidades: number;
  ofertas: number;
};
