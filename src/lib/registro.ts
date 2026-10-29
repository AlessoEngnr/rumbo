// Reglas del registro del participante (HU04). Reflejan los checks de la
// tabla participante (supabase/migrations 0001 y 0002). Sin dependencias de
// servidor: el formulario las usa para habilitar el botón y la ruta API para
// validar.

export type Grupo = "pre" | "uni";

export const GRADOS = {
  pre: ["4.º de secundaria", "5.º de secundaria", "Egresado"],
  uni: ["1.º ciclo", "2.º ciclo", "3.º ciclo"],
} as const satisfies Record<Grupo, readonly string[]>;

export const TIPOS_INSTITUCION = ["Pública", "Privada"] as const;
export type TipoInstitucion = (typeof TIPOS_INSTITUCION)[number];

/** Universitarios: el tipo sale de la gestión de su universidad en v_catalogo. */
export function tipoSegunGestion(gestion: "publica" | "privada"): TipoInstitucion {
  return gestion === "publica" ? "Pública" : "Privada";
}

export const EDAD_MIN = 14;
export const EDAD_MAX = 40;

/** Lo que el navegador envía a POST /api/participantes. */
export type SolicitudRegistro = {
  consentimiento: boolean;
  grupo: Grupo;
  edad: number;
  grado_ciclo: string;
  /** Solo preuniversitarios; a los universitarios lo asigna el servidor. */
  tipo_institucion?: string;
  orientacion_previa: boolean;
  /** Solo universitarios. */
  departamento?: string;
  /** Solo universitarios: la oferta (universidad + carrera + sede). */
  oferta_id?: string;
};

/** Datos ya validados, listos para insertar en participante. */
export type RegistroValido = {
  grupo: Grupo;
  edad: number;
  grado_ciclo: string;
  /** null en universitarios si no lo enviaron: la ruta lo toma de la oferta. */
  tipo_institucion: TipoInstitucion | null;
  orientacion_previa: boolean;
  consentimiento: true;
  departamento: string | null;
  oferta_id: string | null;
};

export type RespuestaRegistro = { codigo: string; participanteId: string; evaluacionId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function edadValida(edad: unknown): edad is number {
  return typeof edad === "number" && Number.isInteger(edad) && edad >= EDAD_MIN && edad <= EDAD_MAX;
}

/** Valida el cuerpo recibido. Devuelve el error en español o los datos limpios. */
export function validarRegistro(cuerpo: unknown): { error: string } | { datos: RegistroValido } {
  if (typeof cuerpo !== "object" || cuerpo === null) return { error: "La solicitud no es válida." };
  const b = cuerpo as Record<string, unknown>;

  if (b.consentimiento !== true) return { error: "Debes aceptar el consentimiento para participar." };
  if (b.grupo !== "pre" && b.grupo !== "uni") return { error: "Elige tu etapa: preuniversitario o universitario." };
  const grupo: Grupo = b.grupo;

  if (!edadValida(b.edad)) return { error: `La edad debe ser un número entero entre ${EDAD_MIN} y ${EDAD_MAX}.` };

  const grados: readonly string[] = GRADOS[grupo];
  if (typeof b.grado_ciclo !== "string" || !grados.includes(b.grado_ciclo)) {
    return {
      error: grupo === "pre"
        ? "Elige tu grado: 4.º de secundaria, 5.º de secundaria o egresado."
        : "Elige tu ciclo: 1.º, 2.º o 3.º ciclo.",
    };
  }

  const esTipo = (x: unknown): x is TipoInstitucion =>
    typeof x === "string" && (TIPOS_INSTITUCION as readonly string[]).includes(x);
  let tipo_institucion: TipoInstitucion | null = null;
  if (grupo === "pre") {
    if (!esTipo(b.tipo_institucion)) return { error: "Indica si tu colegio o academia es público o privado." };
    tipo_institucion = b.tipo_institucion;
  } else if (b.tipo_institucion != null) {
    // Opcional para universitarios; si llega, la ruta comprueba que coincida con la universidad.
    if (!esTipo(b.tipo_institucion)) return { error: "El tipo de institución no es válido." };
    tipo_institucion = b.tipo_institucion;
  }
  if (typeof b.orientacion_previa !== "boolean") {
    return { error: "Indica si recibiste orientación vocacional antes." };
  }

  let departamento: string | null = null;
  let oferta_id: string | null = null;
  if (grupo === "uni") {
    if (typeof b.departamento !== "string" || !b.departamento.trim()) return { error: "Elige el departamento donde estudias." };
    if (typeof b.oferta_id !== "string" || !UUID.test(b.oferta_id)) {
      return { error: "Elige tu universidad, carrera y sede." };
    }
    departamento = b.departamento.trim().toLocaleUpperCase("es");
    oferta_id = b.oferta_id;
  } else if (b.oferta_id != null) {
    return { error: "Solo los universitarios eligen una carrera actual." };
  }

  return {
    datos: {
      grupo,
      edad: b.edad,
      grado_ciclo: b.grado_ciclo,
      tipo_institucion,
      orientacion_previa: b.orientacion_previa,
      consentimiento: true,
      departamento,
      oferta_id,
    },
  };
}

/** Clave de sessionStorage con el id de la evaluación; la leen los pasos siguientes (mini test, perfil, encuesta). */
export const CLAVE_EVALUACION = "rumbo.evaluacionId";
