// Estado completo de la guía que devuelven GET /api/guia/estado y POST /api/guia/accion
// (HU10, secciones 3, 4 y 11 de docs/guia-ia.md), más las funciones puras de oferta y
// búsqueda. Sin dependencias de servidor: la pantalla importa los tipos. Imports
// relativos con .ts para los tests de Node.
import type { Avance, Objetivo } from "./guia-agenda.ts";
import type { Criterio, Eje, OrigenNota, RolMensaje } from "./guia-tipos.ts";
import type { Dimension, Perfil } from "./test.ts";
import type { OfertaPlan, PasoPlan } from "./guia-plan.ts";

// ---------------------------------------------------------------------
// Oferta por departamento (desde v_oferta_por_departamento)
// ---------------------------------------------------------------------
/** Una carrera del catálogo nacional con cuántas universidades la dictan en cada departamento. */
export type CarreraCatalogoGuia = {
  id: string;
  nombre: string;
  familia_id: string | null;
  /** Código INEI del departamento → número de universidades. */
  oferta: Record<string, number>;
};

export type OfertaLugar = { departamento: string; nombre: string; universidades: number };

/** Oferta de la carrera en los lugares, en el orden de los lugares. Vacía = «no se ofrece en tus lugares». */
export function ofertaEnLugares(c: CarreraCatalogoGuia, lugares: string[], nombres: Record<string, string>): OfertaLugar[] {
  return lugares.filter((d) => c.oferta[d] > 0).map((d) => ({ departamento: d, nombre: nombres[d] ?? d, universidades: c.oferta[d] }));
}

const totalEn = (c: CarreraCatalogoGuia, lugares: string[]) => lugares.reduce((s, d) => s + (c.oferta[d] ?? 0), 0);

/**
 * Carreras de una familia ofertadas en los lugares (más universidades primero, luego por
 * nombre) y cuántas de esa familia se ofrecen solo en otros departamentos.
 */
export function carrerasDeFamilia(
  catalogo: CarreraCatalogoGuia[],
  familia: string,
  lugares: string[],
): { en: CarreraCatalogoGuia[]; otras: number } {
  const deFamilia = catalogo.filter((c) => c.familia_id === familia);
  const en = deFamilia
    .filter((c) => totalEn(c, lugares) > 0)
    .sort((a, b) => totalEn(b, lugares) - totalEn(a, lugares) || a.nombre.localeCompare(b.nombre, "es"));
  return { en, otras: deFamilia.length - en.length };
}

/** Minúsculas, sin tildes y con espacios simples (buscador y validación de citas). */
export const normalizar = (s: string) =>
  s.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

export const MAX_RESULTADOS_BUSQUEDA = 8;
export const MIN_BUSQUEDA = 2;
export const MAX_BUSQUEDA = 60;

/**
 * Buscador nacional: coincidencia por subcadena sin tildes. Primero las que empiezan con
 * el texto, luego las ofertadas en los lugares, luego por nombre. Máximo 8.
 */
export function buscarCarreras(catalogo: CarreraCatalogoGuia[], q: string, lugares: string[]): CarreraCatalogoGuia[] {
  const t = normalizar(q);
  if (!t) return [];
  return catalogo
    .map((c) => ({ c, n: normalizar(c.nombre) }))
    .filter((x) => x.n.includes(t))
    .sort(
      (a, b) =>
        Number(b.n.startsWith(t)) - Number(a.n.startsWith(t)) ||
        Number(totalEn(b.c, lugares) > 0) - Number(totalEn(a.c, lugares) > 0) ||
        a.c.nombre.localeCompare(b.c.nombre, "es"),
    )
    .slice(0, MAX_RESULTADOS_BUSQUEDA)
    .map((x) => x.c);
}

// ---------------------------------------------------------------------
// Respuesta de la API
// ---------------------------------------------------------------------
export type NotaVista = {
  id: string;
  tipo: "lugar" | "motivo_carrera" | "presion" | "reaccion" | "eje" | "eleccion";
  departamento: string | null;
  carrera_id: string | null;
  tarjeta_id: string | null;
  presion: string | null;
  eje: string | null;
  valor: string | null;
  resumen: string | null;
  cita: string | null;
  /** 'ia' = «Lo entendió Rumbo», 'participante' = «Lo corregiste». */
  origen: OrigenNota;
  created_at: string;
};

export type TrayectoVista = {
  km: number | null;
  horas: number | null;
  sin_ruta: boolean;
  misma_ciudad: boolean;
  /** «≈ 11 h por carretera»; la pantalla agrega «estimado» al lado. */
  horas_texto: string;
  frecuencia: string;
};

export type LugarVista = {
  codigo: string;
  nombre: string;
  capital: string;
  /** null si el par no está en la tabla trayecto (o aún no hay residencia). */
  trayecto: TrayectoVista | null;
  /** Si la agenda pide la nota «Cómo te sientes». */
  pide_lejania: boolean;
  nota: NotaVista | null;
};

export type CarreraVista = {
  id: string;
  nombre: string;
  familia_id: string | null;
  familia: string | null;
  /** Oferta en los lugares del alumno; vacía = «no se ofrece en tus lugares». */
  oferta: OfertaLugar[];
  en_mente: boolean;
};

export type FichaFamilia = { que_se_hace: string | null; cursos_tipicos: string | null; donde_se_trabaja: string | null };

export type FamiliaFase1 = {
  id: string;
  nombre: string;
  descripcion: string;
  /** Afinidad del test (sin ajuste): con ella se ordenan y se marca el top 3. */
  afinidad: number;
  top: number | null; // 1, 2, 3 o null
  ficha: FichaFamilia;
  /** Carreras de la familia ofertadas en los lugares de búsqueda. */
  carreras: CarreraVista[];
  /** «N carreras más de esta familia en otros departamentos». */
  otras_carreras: number;
};

export type PendienteVista = { objetivo: Objetivo; etiqueta: string; estado: "hecho" | "ahora" | "por_hacer" };

export type SugerenciaVista = { id: string; texto: string };

export type DatoClave = { texto: string; fuente: string; url: string | null; hecho_ids: string[] };

export type TarjetaVista = {
  id: string;
  tipo: "duro" | "engancha";
  titulo: string;
  texto: string;
  eje: Eje | null;
  orden: number;
  /** Las 2 primeras: cuentan para el progreso y la agenda pide su reacción y su porqué. */
  obligatoria: boolean;
  /** true si es de la familia (la carrera no tiene tarjetas propias). */
  de_familia: boolean;
  /** Fuentes de los hechos que respaldan la tarjeta. */
  fuentes: string[];
  reaccion: NotaVista | null;
  /** El porqué (resumen de la nota reaccion), si ya existe. */
  porque: string | null;
};

export type FocoVista = {
  carrera_id: string;
  nombre: string;
  /** true si no está en tus carreras: es la de la familia n.º 1 del test. */
  de_test: boolean;
  /** true si es una carrera sugerida en la fase 3. */
  sugerida: boolean;
  progreso: { hechos: number; total: number };
  completo: boolean;
};

export type LienzoFase2 = {
  foco: CarreraVista & { de_test: boolean };
  pendientes: PendienteVista[];
  progreso: { hechos: number; total: number };
  /** Hechos vigentes; null = «Sin dato verificado». */
  datos: { duracion: DatoClave | null; despues_de_egresar: DatoClave | null; ingreso_egresados: DatoClave | null };
  /** Una fila por lugar del alumno donde se ofrece. Fuente: catálogo SUNEDU. */
  donde: (OfertaLugar & { trayecto: TrayectoVista | null })[];
  ficha: FichaFamilia;
  /** Hasta 6, por orden. */
  tarjetas: TarjetaVista[];
  /** Aviso si no hay tarjetas ni de la carrera ni de su familia. */
  aviso_tarjetas: string | null;
  /** El eje del foco y la nota «Lo que dijiste al ver esta carrera». */
  eje: { eje: Eje; nombre: string; nota: NotaVista | null } | null;
};

/** Fase 3: una carrera sugerida, con por qué Rumbo la propone. */
export type SugeridaVista = { carrera: CarreraVista; razon: string; origen: "ia" | "regla" };

/** Fase 3: una carrera que se puede poner en la balanza. */
export type CandidataVista = CarreraVista & {
  /** De dónde salió: tus carreras, la de tu test (fase 2) o una sugerida (fase 3). */
  origen: "mente" | "test" | "sugerida";
  seleccionada: boolean;
};

export type LienzoFase3 = {
  /** Vacía si no hubo ninguna viable en tus lugares. */
  sugeridas: SugeridaVista[];
  /** La sugerida en pantalla, con el mismo lienzo de la fase 2. */
  foco: LienzoFase2 | null;
  candidatas: CandidataVista[];
  balanza: { min: number; max: number; elegidas: number; pendiente: PendienteVista };
};

/** Fase 4: una finalista en la balanza, con todo lo que se compara. */
export type FilaBalanzaVista = {
  carrera: CarreraVista;
  origen: CandidataVista["origen"];
  /** Puesto de su familia en tu ranking final (1 = la más afín). */
  familia_puesto: number | null;
  /** Hechos vigentes en tus lugares; null = «Sin dato verificado». */
  datos: { duracion: DatoClave | null; ingreso: DatoClave | null; pension: DatoClave | null; admision: DatoClave | null };
  /** El lugar más cercano de los tuyos donde se ofrece, con su trayecto estimado. */
  cercania: { departamento: string; nombre: string; trayecto: TrayectoVista | null } | null;
  /** Tus reacciones a sus tarjetas. */
  reacciones: { entusiasma: number; aceptaria: number; desanimaria: number };
  motivo: string | null;
  /** Tus porqués de sus tarjetas (máx. 3). */
  porques: string[];
  /** De lo que priorizaste, en qué destaca frente a las demás (en el orden de tus prioridades). */
  destaca: Criterio[];
};

export type LienzoFase4 = {
  criterios: { id: Criterio; nombre: string; mide: string }[];
  prioridades: Criterio[];
  filas: FilaBalanzaVista[];
  /** Por criterio, qué finalistas tienen el mejor valor (vacío si el criterio no distingue). */
  mejores: Record<Criterio, string[]>;
  eleccion: string | null;
  plan_b: string | null;
  /** Por qué eligió su primera opción. */
  nota_eleccion: NotaVista | null;
  pendientes: PendienteVista[];
};

/** Fase 5: una universidad donde postular, con su departamento y el viaje estimado. */
export type OfertaPlanVista = OfertaPlan & { departamento_nombre: string; trayecto: TrayectoVista | null };

/** Fase 5: su primera opción o su plan B, con las universidades de sus lugares. */
export type OpcionPlan = { rol: "primera" | "plan_b"; carrera: CarreraVista; ofertas: OfertaPlanVista[]; elegida: string | null };

export type LienzoFase5 = {
  opciones: OpcionPlan[];
  /** Próximos pasos (guia-plan.ts). */
  pasos: PasoPlan[];
  primer_paso: string | null;
  pendientes: PendienteVista[];
};

export type MensajeVista = { id: string; fase: number; rol: RolMensaje; texto: string; created_at: string };

export type AvanceVista = { ok: boolean; faltan: { objetivo: Avance["faltan"][number]; etiqueta: string }[] };

export type EstadoGuia = {
  evaluacion_id: string;
  grupo: "pre" | "uni";
  fase: 1 | 2 | 3 | 4 | 5;
  fase_max: number;
  terminada: boolean;
  perfil: { inicial: Perfil; codigo: [Dimension, Dimension, Dimension]; nombre: string };
  /** Ranking final (base del test + ajuste), de mayor a menor. */
  ranking: { id: string; nombre: string; base: number; ajuste: number; final: number }[];
  residencia: {
    provincia: { codigo: string; nombre: string; capital: string };
    departamento: { codigo: string; nombre: string };
  } | null;
  lugares: LugarVista[];
  lugares_no_sabe: boolean;
  /** Donde se buscan carreras: los lugares o, si no hay, el departamento de residencia. */
  lugares_busqueda: { codigo: string; nombre: string }[];
  carreras_en_mente: (CarreraVista & { motivo: NotaVista | null })[];
  no_sabe_carreras: boolean;
  presiones: string[];
  /** Todas las notas activas («Lo que sé de ti»). */
  notas: NotaVista[];
  /** Títulos de las tarjetas con reacción, para «Tus reacciones». */
  tarjetas_reaccionadas: Record<string, { titulo: string; carrera_id: string | null }>;
  /** Focos de la fase en pantalla: en la 3, las sugeridas; si no, los de la fase 2. */
  focos: FocoVista[];
  /** El foco en pantalla (foco_actual si sigue siendo foco de la fase; si no, el primero). */
  foco_actual: string | null;
  lienzo: { fase1: { familias: FamiliaFase1[] }; fase2: LienzoFase2 | null; fase3: LienzoFase3 | null; fase4: LienzoFase4 | null; fase5: LienzoFase5 | null };
  /** Pendientes de la fase en pantalla (en la 2 y la 3, los del foco). */
  pendientes: PendienteVista[];
  /** clave: la del pendiente (claveObjetivo); las sugerencias se envían con ella en `para`. */
  siguiente: { objetivo: Objetivo; clave: string; etiqueta: string; pregunta: string; sugerencias: SugerenciaVista[] };
  avance: { fase1: AvanceVista; fase2: AvanceVista; fase3: AvanceVista; fase4: AvanceVista; fase5: AvanceVista };
  /** Resumen del cierre (sección 12) cuando la fase 5 está completa. */
  cierre: { texto: string } | null;
  /** Chat con IA: si se puede escribir y cuántas llamadas quedan (tope por evaluación). */
  ia: { disponible: boolean; restantes: number };
  /**
   * GET /api/guia/estado: los últimos 50 de cada fase. POST /api/guia/accion: solo los
   * nuevos de esa acción (la pantalla los añade a los que ya tiene).
   */
  mensajes: MensajeVista[];
  nota_osm: string;
  /** Solo en `terminar`: adónde llevar al alumno. */
  redirigir?: string;
};

/** 400 de ir_fase y terminar cuando faltan pendientes. */
export type ErrorAvance = { error: string; faltan: AvanceVista["faltan"] };
