// Textos fijos de la guía mientras no exista la IA (HU10, principio 9 de docs/guia-ia.md):
// la pregunta de cada pendiente, sus sugerencias (máx. 3) y las respuestas a las
// preguntas frecuentes. Funciones puras: el servidor arma ContextoTextos y aquí solo
// se redacta. Los imports son relativos y con .ts para que los tests de Node carguen
// el archivo directamente.
//
// Cuando el alumno elige una sugerencia que responde un pendiente, la nota se crea
// con el resumen y el valor fijos de la sugerencia (origen 'ia'); ver aplicarSugerencia
// en guia-servidor.ts.
import { frecuenciaVisitas, horasTexto, type Trayecto } from "./guia-lugares.ts";
import type { Objetivo } from "./guia-agenda.ts";
import { CRITERIOS, type Eje, type PresionConNota, type ValorLugar, type ValorReaccion } from "./guia-tipos.ts";
import { DETALLE_CRITERIO, NOMBRE_CRITERIO } from "./guia-balanza.ts";

// ---------------------------------------------------------------------
// Etiquetas (las mismas del prototipo)
// ---------------------------------------------------------------------
export const ETIQUETA_PRESION: Record<string, string> = {
  familia: "Mi familia",
  puntaje: "El puntaje de admisión",
  dinero: "El dinero",
  amigos: "Mis amigos",
  nada: "Nada en especial",
};
export const ETIQUETA_REACCION: Record<ValorReaccion, string> = {
  entusiasma: "Me entusiasma",
  aceptaria: "Lo aceptaría",
  desanimaria: "Me desanimaría",
};
export const ETIQUETA_LUGAR: Record<ValorLugar, string> = {
  me_animo: "Me animo",
  lo_pensaria: "Lo pensaría",
  no_me_iria: "No me iría",
};
export const NOMBRE_EJE: Record<Eje, string> = {
  estudios: "Años de estudio",
  ingresos: "Ingresos",
  lugar: "Lugar",
  horario: "Horario",
  personas: "Trato con personas",
  autonomia: "Autonomía",
};

/** Opción de un eje: lo que dice el alumno (texto) y cómo queda anotado (resumen, 2.ª persona). */
type OpcionEje = { texto: string; resumen: string };
export const OPCIONES_EJE: { [E in Eje]: Record<string, OpcionEje> } = {
  estudios: {
    cortos: { texto: "Prefiero una carrera corta", resumen: "Prefieres una carrera más bien corta" },
    largos_ok: { texto: "Si me gusta, no importa que sea larga", resumen: "Estudiar muchos años no te frena si la carrera te gusta" },
    sin_preferencia: { texto: "Me da igual", resumen: "La duración de los estudios no te pesa al elegir" },
  },
  ingresos: {
    estables: { texto: "Prefiero un sueldo estable", resumen: "Prefieres un sueldo estable" },
    altos_con_riesgo: { texto: "Prefiero poder ganar más aunque sea incierto", resumen: "Prefieres poder ganar más aunque haya riesgo" },
    sin_preferencia: { texto: "Me da igual", resumen: "Los ingresos no son lo que más te pesa al elegir" },
  },
  lugar: {
    cerca_familia: { texto: "Quiero quedarme cerca de mi familia", resumen: "Quieres trabajar cerca de tu familia" },
    dispuesto_mudarse: { texto: "Puedo mudarme si hace falta", resumen: "Podrías mudarte si el trabajo lo pide" },
    sin_preferencia: { texto: "Me da igual", resumen: "No te importa mucho dónde te toque trabajar" },
  },
  horario: {
    predecible: { texto: "Quiero un horario predecible", resumen: "Quieres un horario predecible" },
    variable_ok: { texto: "Acepto turnos o noches", resumen: "Aceptarías turnos, noches o feriados" },
    sin_preferencia: { texto: "Me da igual", resumen: "El horario no te pesa al elegir" },
  },
  personas: {
    personas_ok: { texto: "Me gusta tratar con personas", resumen: "Te ves tratando con personas, incluso en momentos difíciles" },
    datos_cosas: { texto: "Prefiero trabajar con datos, cosas o ideas", resumen: "Prefieres trabajar con datos, cosas o ideas" },
    sin_preferencia: { texto: "Me da igual", resumen: "Te da igual tratar con personas o con datos y cosas" },
  },
  autonomia: {
    instrucciones_claras: { texto: "Prefiero instrucciones claras", resumen: "Prefieres tareas con instrucciones claras" },
    decidir_solo: { texto: "Prefiero decidir por mi cuenta", resumen: "Prefieres tener margen para decidir por tu cuenta" },
    sin_preferencia: { texto: "Me da igual", resumen: "Te da igual seguir instrucciones o decidir por tu cuenta" },
  },
};

// ---------------------------------------------------------------------
// Contexto que arma el servidor
// ---------------------------------------------------------------------
/** Un dato verificado (hecho vigente) listo para citarse. */
export type DatoTexto = { texto: string; fuente: string };

export type ContextoTextos = {
  /** Nombre de la provincia de residencia ('Otuzco'). */
  provincia: string | null;
  /** Código INEI → nombre y capital del departamento. */
  departamentos: Record<string, { nombre: string; capital: string }>;
  /** Departamento de estudio → trayecto desde la provincia de residencia. */
  trayectos: Record<string, Trayecto | null | undefined>;
  /** carrera_id → nombre. */
  carreras: Record<string, string>;
  /** tarjeta_id → título. */
  tarjetas: Record<string, string>;
  /** tarjeta_id → valor de la reacción activa. */
  reacciones: Record<string, ValorReaccion>;
  /** Datos clave del foco en pantalla (si los hay): para la pregunta del eje y las preguntas frecuentes. */
  datosFoco: { carrera_id: string; duracion: DatoTexto | null; servicio: DatoTexto | null; ingreso: DatoTexto | null } | null;
};

// ---------------------------------------------------------------------
// Sugerencias
// ---------------------------------------------------------------------
export type AccionSugerencia =
  | "lugares_no_sabe"
  | "no_sabe_carreras"
  | "ir_fase_2"
  | "ir_fase_3"
  | "ir_fase_4"
  | "ir_fase_5"
  | "cambiar_foco"
  | "terminar";

/** Qué pasa al elegir la sugerencia. */
export type EfectoSugerencia =
  /** Responde el pendiente: crea la nota con este resumen y valor (origen 'ia'). */
  | { tipo: "nota"; resumen: string; valor: string | null }
  /** Ejecuta una acción de la guía. */
  | { tipo: "accion"; accion: AccionSugerencia }
  /** Pregunta frecuente: Rumbo responde con un texto fijo y no cambia nada. */
  | { tipo: "pregunta"; respuesta: string };

export type Sugerencia = { id: string; texto: string; efecto: EfectoSugerencia };

export const MAX_SUGERENCIAS = 3;
export const PREFIERO_NO_DECIRLO = { texto: "Prefiero no decirlo", resumen: "Preferiste no decirlo" } as const;

const nota = (id: string, texto: string, resumen: string, valor: string | null = null): Sugerencia => ({
  id,
  texto,
  efecto: { tipo: "nota", resumen, valor },
});
const noDecir = () => nota("no_decir", PREFIERO_NO_DECIRLO.texto, PREFIERO_NO_DECIRLO.resumen);
const accion = (id: string, texto: string, a: AccionSugerencia): Sugerencia => ({ id, texto, efecto: { tipo: "accion", accion: a } });
const pregunta = (id: string, texto: string, respuesta: string): Sugerencia => ({ id, texto, efecto: { tipo: "pregunta", respuesta } });

/** Respuestas fijas a las preguntas frecuentes (sección 3, «Preguntas libres»). */
export const RESPUESTAS = {
  paraQue:
    "Para mostrarte carreras de los lugares donde de verdad estudiarías y calcular qué tan lejos quedaría cada uno de tu casa. Así ves también cada cuánto podrías visitar a tu familia.",
  tiempoViaje:
    "Es un estimado por carretera entre la capital de tu provincia y la capital del departamento, sin contar paradas. El viaje real en bus puede tardar más. Lo calculamos con datos de © colaboradores de OpenStreetMap.",
  cambiarDespues: "Sí. Puedes añadir o quitar carreras cuando quieras; no es un compromiso.",
  cuantasFinalistas:
    "Entre 2 y 5. Elige las que de verdad quieras comparar: pueden ser las que ya tenías en mente o las que te sugerí. Puedes cambiarlas cuando quieras.",
  criterios: CRITERIOS.map((c) => `«${NOMBRE_CRITERIO[c]}»: miro ${DETALLE_CRITERIO[c].mide}.`).join(" "),
  noSeguro:
    "Está bien no estar seguro. Elige la que hoy te parezca mejor: puedes cambiarla cuando quieras. Lo importante es que sepas por qué.",
  planB: "Por si no ingresas a la primera o cambias de idea: tener otra carrera pensada te da tranquilidad para postular.",
  comoUniversidad:
    "Compara lo que te muestro de cada una: si es pública o privada, la pensión, las formas de ingresar y qué tan lejos queda. Lo que no está verificado, pregúntalo en su web o en su oficina de admisión.",
  sinDato: "No tengo un dato verificado sobre eso.",
} as const;

/** Primera letra en minúscula, salvo en siglas («SERUMS: 12 meses…» queda igual). */
const minuscula = (s: string) => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const nombreCarrera = (c: ContextoTextos, id: string) => c.carreras[id] ?? "esta carrera";

// ---------------------------------------------------------------------
// Lejanía (sección 3): la frase se arma con las horas y la frecuencia calculadas
// ---------------------------------------------------------------------
/** «≈ 11 h por carretera» → «unas 11 h»; «≈ 30 min…» → «unos 30 min»; «más de 14 h…» → «más de 14 h». */
export function horasHabladas(t: Trayecto): string {
  const h = horasTexto(t).replace(" por carretera", "");
  if (!h.startsWith("≈ ")) return h;
  const cifra = h.slice(2);
  return cifra.endsWith("min") ? `unos ${cifra}` : `unas ${cifra}`;
}

export function preguntaLejania(departamento: string, c: ContextoTextos): string {
  const t = c.trayectos[departamento];
  const destino = c.departamentos[departamento]?.capital ?? c.departamentos[departamento]?.nombre ?? "ese lugar";
  const desde = c.provincia ?? "tu provincia";
  if (!t) return `¿Cómo te sentirías estudiando en ${c.departamentos[departamento]?.nombre ?? destino}, lejos de tu familia?`;
  if (t.sin_ruta || t.horas == null) {
    return `Desde ${desde} no hay carretera directa a ${destino}: se llega en avión o por río. Lo realista sería ver a tu familia en vacaciones. ¿Cómo te sentirías con eso?`;
  }
  return `Desde ${desde} hasta ${destino} son ${horasHabladas(t)} por carretera (estimado). Con esa distancia, ${minuscula(frecuenciaVisitas(t))} ¿Cómo te sentirías con eso?`;
}

// ---------------------------------------------------------------------
// Pregunta del eje (sección 4): apoyada en un dato del foco cuando lo hay
// ---------------------------------------------------------------------
export function preguntaEje(eje: Eje, carreraId: string, c: ContextoTextos): string {
  const carrera = nombreCarrera(c, carreraId);
  const d = c.datosFoco?.carrera_id === carreraId ? c.datosFoco : null;
  switch (eje) {
    case "estudios":
      if (d?.duracion) {
        const despues = d.servicio ? ` Además, al egresar: ${minuscula(d.servicio.texto)} (${d.servicio.fuente}).` : "";
        return `${carrera} dura ${d.duracion.texto} según las universidades.${despues} ¿Te parece mucho, o estaría bien si es lo que te gusta?`;
      }
      return `Pensando en ${carrera}: ¿preferirías una carrera corta, o no te importa que sea larga si te gusta?`;
    case "ingresos":
      if (d?.ingreso) {
        return `Según ${d.ingreso.fuente}, los egresados de ${carrera} tienen ingresos de ${d.ingreso.texto}. ¿Qué pesa más para ti: un sueldo estable o poder ganar más aunque sea incierto?`;
      }
      return `Pensando en ${carrera}: ¿qué pesa más para ti, un sueldo estable o poder ganar más aunque sea incierto?`;
    case "lugar":
      if (d?.servicio) {
        return `En ${carrera}, al egresar: ${minuscula(d.servicio.texto)} (${d.servicio.fuente}). Pensando en tu trabajo, ¿quieres quedarte cerca de tu familia o podrías mudarte si hace falta?`;
      }
      return `Pensando en tu trabajo después de ${carrera}: ¿quieres quedarte cerca de tu familia o podrías mudarte si hace falta?`;
    case "horario":
      return `Pensando en cómo sería trabajar de ${carrera}: ¿quieres un horario predecible, o aceptarías turnos, noches o feriados?`;
    case "personas":
      return `Pensando en tu día a día en ${carrera}: ¿te ves tratando con personas, aun en momentos difíciles, o prefieres trabajar con datos, cosas o ideas?`;
    case "autonomia":
      return `Pensando en tu trabajo en ${carrera}: ¿prefieres tareas con instrucciones claras o tener margen para decidir por tu cuenta?`;
  }
}

// ---------------------------------------------------------------------
// Pregunta y sugerencias de cada pendiente
// ---------------------------------------------------------------------
const PREGUNTA_PRESION: Record<PresionConNota, string> = {
  familia: "Marcaste que tu familia te presiona. ¿Qué es lo que sientes que esperan de ti?",
  puntaje: "Marcaste el puntaje de admisión. ¿Qué es lo que te preocupa?",
  dinero: "Marcaste el dinero. ¿Qué es lo que te preocupa de eso?",
  amigos: "Marcaste a tus amigos. ¿Cómo influyen en lo que eliges?",
};
const SUGERENCIAS_PRESION: Record<PresionConNota, [string, string][]> = {
  familia: [
    ["Esperan que estudie una carrera en particular", "Sientes que tu familia espera que estudies una carrera en particular"],
    ["En mi casa dicen que solo algunas carreras valen la pena", "En tu casa sienten que solo algunas carreras valen la pena"],
  ],
  puntaje: [
    ["Tengo miedo de no ingresar a la nacional", "Te preocupa no alcanzar el puntaje de la nacional"],
    ["Me preocupa no ingresar a la que quiero", "Te preocupa no ingresar a la carrera que quieres"],
  ],
  dinero: [
    ["No sé si mi familia podría pagar una privada", "No sabes si tu familia podría pagar una universidad privada"],
    ["Me preocupa cuánto ganaría después", "Te preocupa cuánto ganarías al egresar"],
  ],
  amigos: [
    ["Mis amigos van a estudiar otra cosa y eso me jala", "Lo que van a estudiar tus amigos te jala"],
    ["No quiero quedarme solo en otra ciudad", "No quieres quedarte sin tus amigos en otra ciudad"],
  ],
};
const PREGUNTA_PORQUE: Record<ValorReaccion, string> = {
  desanimaria: "¿Por qué te desanimaría?",
  aceptaria: "¿Por qué lo aceptarías, aunque no te encante?",
  entusiasma: "¿Qué es lo que te entusiasma?",
};
const SUGERENCIAS_PORQUE: Record<ValorReaccion, [string, string][]> = {
  desanimaria: [
    ["No me veo haciendo eso todos los días", "No te ves haciendo eso todos los días"],
    ["Siento que es demasiado", "Lo sientes como demasiado esfuerzo"],
  ],
  aceptaria: [
    ["No me encanta, pero lo haría", "No te encanta, pero lo harías por la carrera"],
    ["Es parte de cualquier trabajo", "Lo ves como parte normal de cualquier trabajo"],
  ],
  entusiasma: [
    ["Eso es justo lo que me gusta", "Es justo el tipo de cosa que te gusta hacer"],
    ["Me imagino haciéndolo", "Te imaginas haciéndolo"],
  ],
};

/** Lo que Rumbo pregunta en el chat para el pendiente (texto de respaldo de la sección 10). */
export function preguntaDe(o: Objetivo, c: ContextoTextos): string {
  switch (o.tipo) {
    case "residencia":
      return "Antes de ver carreras: ¿en qué departamento y provincia vive tu familia? Elígelo en «Dónde vives», en el centro.";
    case "lugares":
      return "¿En qué departamentos te imaginas estudiando? Puedes elegir hasta 3, aunque no estés seguro. Las carreras que te muestre serán de esos lugares.";
    case "lejania":
      return preguntaLejania(o.departamento, c);
    case "elegir":
      return "¿Qué carreras tienes en mente? Búscalas o añádelas desde las familias (hasta 4). Te muestro las que se ofrecen en tus lugares.";
    case "motivo":
      return `¿Por qué ${nombreCarrera(c, o.carrera_id)}? Cuéntame qué te atrae, aunque sea algo simple.`;
    case "presion":
      return PREGUNTA_PRESION[o.presion as PresionConNota] ?? "¿Qué es lo que te presiona?";
    case "listo1":
      return "Ya tengo tu punto de partida. Puedes preguntarme lo que quieras o pasamos a conocer la realidad de cada carrera.";
    case "reaccion":
      return `Mira la tarjeta «${c.tarjetas[o.tarjeta_id] ?? "de esta carrera"}» de ${nombreCarrera(c, o.carrera_id)}. ¿Qué te parece? Elige una reacción en la tarjeta.`;
    case "porque": {
      const r = c.reacciones[o.tarjeta_id];
      return r ? PREGUNTA_PORQUE[r] : "¿Por qué reaccionaste así?";
    }
    case "eje":
      return preguntaEje(o.eje, o.carrera_id, c);
    case "otro_foco":
      return `Listo con esta. Sigamos con ${nombreCarrera(c, o.carrera_id)}.`;
    case "listo2":
      return "Ya viste la realidad de todas tus carreras. Ahora te voy a mostrar otras que quizá no habías considerado.";
    case "finalistas":
      return "¿Cuáles quieres poner en la balanza? Elige entre 2 y 5 de las carreras que viste, en «Tu balanza». En la siguiente fase las compararemos.";
    case "listo3":
      return "Listo: ya elegiste qué carreras comparar. Ahora pongámoslas en la balanza, lado a lado.";
    case "prioridades":
      return "Antes de comparar: ¿qué es lo que más te importa al elegir? Marca hasta 3 en «Lo que más te importa», en orden.";
    case "eleccion":
      return "Mira la comparación. Si hoy tuvieras que elegir, ¿cuál sería tu primera opción? Márcala en la balanza; no es definitivo.";
    case "plan_b":
      return "¿Y cuál sería tu plan B, si la primera no se da?";
    case "porque_eleccion":
      return `¿Por qué ${nombreCarrera(c, o.carrera_id)} como primera opción?`;
    case "listo4":
      return "Ya tienes tu primera opción y tu plan B. Ahora armemos tu plan: dónde postular y qué hacer primero.";
    case "universidad":
      return `¿En qué universidad postularías a ${nombreCarrera(c, o.carrera_id)}? Elígela en «Dónde postular».`;
    case "primer_paso":
      return "Último paso: mira tu plan. ¿Qué vas a hacer primero, esta semana?";
    case "listo5":
      return "¡Listo! Ya tienes tu plan. Termina la guía para ver tu resumen y responder una encuesta corta sobre cómo te fue.";
  }
}

/**
 * Clave única del pendiente («lejania:15», «porque::c-med:t1»…). Viaja con cada sugerencia:
 * los id de sugerencia se repiten entre pendientes (me_animo en cada lugar, motivo_1 en cada
 * carrera), así que el id solo no dice a qué pregunta responde.
 */
export function claveObjetivo(o: Objetivo): string {
  const x = o as { tipo: string; departamento?: string; carrera_id?: string; tarjeta_id?: string; presion?: string; eje?: string };
  return [x.tipo, x.departamento, x.carrera_id, x.tarjeta_id, x.presion, x.eje].map((v) => v ?? "").join(":").replace(/:+$/, "");
}

export const SUGERENCIA_VENCIDA =
  "Esa respuesta era para una pregunta anterior, así que no la guardé. Responde la pregunta más reciente.";

/**
 * La sugerencia `id` del pendiente `para`, si ese sigue siendo el pendiente actual `o`.
 * null si el pendiente ya cambió (un clic viejo que quedó en cola) o si el id no existe.
 */
export function elegirSugerencia(o: Objetivo, c: ContextoTextos, id: string, para: string): Sugerencia | null {
  if (para !== claveObjetivo(o)) return null;
  return sugerenciasDe(o, c).find((s) => s.id === id) ?? null;
}

/** Sugerencias del pendiente (máx. 3), escritas como respuestas del alumno. */
export function sugerenciasDe(o: Objetivo, c: ContextoTextos): Sugerencia[] {
  const s = ((): Sugerencia[] => {
    switch (o.tipo) {
      case "residencia":
        return [pregunta("para_que", "¿Para qué me preguntas esto?", RESPUESTAS.paraQue)];
      case "lugares":
        return [accion("no_se", "Todavía no sé", "lugares_no_sabe"), pregunta("para_que", "¿Para qué me preguntas esto?", RESPUESTAS.paraQue)];
      case "lejania":
        return [
          nota("me_animo", "Me animo, quiero conocer otra ciudad", "Te anima vivir en otra ciudad aunque veas menos a tu familia", "me_animo"),
          nota("lo_pensaria", "Lo pensaría, extrañaría a mi familia", "Lo pensarías: extrañarías a tu familia", "lo_pensaria"),
          nota("no_me_iria", "No me iría tan lejos", "No te irías tan lejos de tu familia", "no_me_iria"),
        ];
      case "elegir":
        return [accion("no_se", "Todavía no sé", "no_sabe_carreras"), pregunta("despues", "¿Puedo cambiarlas después?", RESPUESTAS.cambiarDespues)];
      case "motivo": {
        const carrera = nombreCarrera(c, o.carrera_id);
        return [
          nota("motivo_1", "Me llama la atención lo que hacen", `Te llama la atención lo que se hace en ${carrera}`.slice(0, 160)),
          nota("motivo_2", "No sé bien, me dio curiosidad", `${carrera} te da curiosidad, aunque aún no sabes bien por qué`.slice(0, 160)),
          noDecir(),
        ];
      }
      case "presion":
        return [...(SUGERENCIAS_PRESION[o.presion as PresionConNota] ?? []).map(([t, r], i) => nota(`presion_${i + 1}`, t, r)), noDecir()];
      case "listo1":
        return [
          pregunta("tiempo_viaje", "¿Cómo calculas el tiempo de viaje?", RESPUESTAS.tiempoViaje),
          accion("realidad", "Pasemos a la realidad", "ir_fase_2"),
        ];
      case "reaccion": {
        const d = c.datosFoco?.carrera_id === o.carrera_id ? c.datosFoco : null;
        const carrera = nombreCarrera(c, o.carrera_id);
        const respuesta = d?.ingreso
          ? `Según ${d.ingreso.fuente}, los egresados de ${carrera} tienen ingresos de ${d.ingreso.texto}. Ojo: es un dato de egresados de hace unos años.`
          : RESPUESTAS.sinDato;
        return [pregunta("cuanto_se_gana", `¿Cuánto se gana en ${carrera}?`, respuesta)];
      }
      case "porque": {
        const r = c.reacciones[o.tarjeta_id];
        return [...(r ? SUGERENCIAS_PORQUE[r] : []).map(([t, res], i) => nota(`porque_${i + 1}`, t, res)), noDecir()];
      }
      case "eje":
        return Object.entries(OPCIONES_EJE[o.eje]).map(([valor, op]) => nota(valor, op.texto, op.resumen, valor));
      case "otro_foco":
        return [accion("vamos", "Vamos", "cambiar_foco")];
      case "listo2":
        return [accion("ver_otras", "Ver otras carreras", "ir_fase_3")];
      case "finalistas":
        return [pregunta("cuantas", "¿Cuántas puedo elegir?", RESPUESTAS.cuantasFinalistas)];
      case "listo3":
        return [accion("balanza", "Ponerlas en la balanza", "ir_fase_4")];
      case "prioridades":
        return [pregunta("criterios", "¿Qué significa cada opción?", RESPUESTAS.criterios)];
      case "eleccion":
        return [pregunta("no_seguro", "¿Y si no estoy seguro?", RESPUESTAS.noSeguro)];
      case "plan_b":
        return [pregunta("para_que_b", "¿Para qué sirve un plan B?", RESPUESTAS.planB)];
      case "porque_eleccion": {
        const carrera = nombreCarrera(c, o.carrera_id);
        return [
          nota("eleccion_1", "Es la que más me entusiasmó", `${carrera} es la que más te entusiasmó`.slice(0, 160)),
          nota("eleccion_2", "Es la que mejor encaja con lo que me importa", `${carrera} es la que mejor encaja con lo que te importa`.slice(0, 160)),
          noDecir(),
        ];
      }
      case "listo4":
        return [accion("plan", "Armar mi plan", "ir_fase_5")];
      case "universidad":
        return [pregunta("como_universidad", "¿Cómo elijo universidad?", RESPUESTAS.comoUniversidad)];
      case "primer_paso":
        return [
          nota("paso_web", "Revisar la web de admisión de la universidad", "Revisar la web de admisión de la universidad"),
          nota("paso_familia", "Conversar con mi familia sobre mi plan", "Conversar con tu familia sobre tu plan"),
          nota("paso_beca", "Averiguar becas y créditos en PRONABEC", "Averiguar becas y créditos en PRONABEC"),
        ];
      case "listo5":
        return [accion("terminar", "Terminar la guía", "terminar")];
    }
  })();
  return s.slice(0, MAX_SUGERENCIAS);
}

// ---------------------------------------------------------------------
// Etiquetas de los pendientes (chips del lienzo y «Ahora: …» del chat)
// ---------------------------------------------------------------------
export function etiquetaPendiente(o: Objetivo, c: ContextoTextos): string {
  switch (o.tipo) {
    case "residencia":
      return "Dónde vives";
    case "lugares":
      return "Dónde estudiarías";
    case "lejania":
      return `Lejanía: ${c.departamentos[o.departamento]?.nombre ?? o.departamento}`;
    case "elegir":
      return "Tus carreras";
    case "motivo":
      return `Por qué ${nombreCarrera(c, o.carrera_id)}`;
    case "presion":
      return `Te presiona: ${minuscula(ETIQUETA_PRESION[o.presion] ?? o.presion)}`;
    case "reaccion":
      return c.tarjetas[o.tarjeta_id] ?? "Tu reacción";
    case "porque":
      return `Por qué: ${c.tarjetas[o.tarjeta_id] ?? "tu reacción"}`;
    case "eje":
      return NOMBRE_EJE[o.eje];
    case "otro_foco":
      return `Seguir con ${nombreCarrera(c, o.carrera_id)}`;
    case "listo1":
      return "Listo para conocer la realidad";
    case "listo2":
      return "Listo para ver otras carreras";
    case "finalistas":
      return "Tu balanza";
    case "listo3":
      return "Listo para la balanza";
    case "prioridades":
      return "Lo que más te importa";
    case "eleccion":
      return "Tu primera opción";
    case "plan_b":
      return "Tu plan B";
    case "porque_eleccion":
      return `Por qué ${nombreCarrera(c, o.carrera_id)}`;
    case "listo4":
      return "Listo para armar tu plan";
    case "universidad":
      return "Dónde postular";
    case "primer_paso":
      return "Tu primer paso";
    case "listo5":
      return "Listo para terminar";
  }
}

// ---------------------------------------------------------------------
// Mensajes de Rumbo al empezar
// ---------------------------------------------------------------------
/** Verbos simples por dimensión (regla 9 del prompt). */
const VERBO: Record<string, string> = { R: "construir", I: "investigar", A: "crear", S: "ayudar a otros", E: "liderar", C: "organizar" };
/** «y» o «e» (antes de i- o hi- sin diptongo: «Salud e Ingeniería»). */
const conjuncion = (siguiente: string) => (/^h?[ií](?![aeou])/i.test(siguiente) ? "e" : "y");
/** «a, b y c». */
export function lista(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  const ultimo = xs[xs.length - 1];
  return `${xs.slice(0, -1).join(", ")} ${conjuncion(ultimo)} ${ultimo}`;
}

export function saludoInicial(codigo: readonly string[], top3: string[]): string[] {
  return [
    `Hola. Tu test muestra que te atrae ${lista(codigo.map((d) => VERBO[d] ?? d))}. Por eso tus familias más afines son ${lista(top3)}.`,
    "Un test mide lo que te gusta hacer, no cómo quieres vivir. Eso lo vamos a ir viendo juntos.",
  ];
}

export const inicioFase2 = (carrera: string | null) =>
  carrera
    ? `Vamos a ver cómo es en la práctica cada carrera de tu lista. Empecemos por ${carrera}.`
    : "En esta fase no hay carreras que revisar: no tienes carreras en mente y tu familia más afín no tiene carreras en tus lugares.";
