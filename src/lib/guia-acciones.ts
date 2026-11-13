// Validación del cuerpo de POST /api/guia/accion (HU10, sección 11 de docs/guia-ia.md).
// Solo revisa la forma; lo que depende de la base (que el lugar exista, que la nota sea
// del alumno, el máximo de lugares…) lo revisa guia-servidor.ts. Sin dependencias de
// servidor; imports relativos con .ts para los tests de Node.
import { CRITERIOS, MAX_PRIORIDADES, MAX_RESUMEN_NOTA, PRESIONES, type Criterio, type Presion } from "./guia-tipos.ts";

export type Accion =
  | { tipo: "residencia"; provincia: string }
  | { tipo: "agregar_lugar"; departamento: string }
  | { tipo: "quitar_lugar"; departamento: string }
  | { tipo: "lugares_no_sabe"; valor: boolean }
  | { tipo: "agregar_carrera"; carrera_id: string }
  | { tipo: "quitar_carrera"; carrera_id: string }
  | { tipo: "no_sabe_carreras"; valor: boolean }
  | { tipo: "presiones"; lista: Presion[] }
  | { tipo: "cambiar_foco"; carrera_id: string }
  | { tipo: "reaccion"; tarjeta_id: string; valor: string; carrera_id?: string }
  | { tipo: "editar_nota"; nota_id: string; resumen?: string; valor?: string }
  /** `para`: clave del pendiente al que responde (claveObjetivo, en estado.siguiente.clave). */
  | { tipo: "sugerencia"; id: string; para: string }
  | { tipo: "ir_fase"; fase: 1 | 2 | 3 | 4 | 5 }
  /** Fase 3: pone (valor true) o quita una carrera de la balanza. */
  | { tipo: "finalista"; carrera_id: string; valor: boolean }
  /** Mensaje escrito en el chat: lo responde la IA (sección 9) o, sin IA, un texto de respaldo. */
  | { tipo: "texto"; texto: string }
  /** Fase 4: lo que más le importa al comparar, en orden (máx. 3). */
  | { tipo: "prioridades"; lista: Criterio[] }
  /** Fase 4: marca una finalista como primera opción o plan B. */
  | { tipo: "elegir"; carrera_id: string; rol: "primera" | "plan_b" }
  /** Fase 4: por qué eligió su primera opción, escrito por el alumno. */
  | { tipo: "porque_eleccion"; resumen: string }
  /** Fase 5: la universidad (oferta) donde postularía su primera opción o su plan B. */
  | { tipo: "universidad"; rol: "primera" | "plan_b"; oferta_id: string }
  /** Fase 5: lo que hará primero. */
  | { tipo: "primer_paso"; texto: string }
  | { tipo: "terminar" };

export const MAX_TEXTO = 600;

export const TIPOS_ACCION = [
  "residencia",
  "agregar_lugar",
  "quitar_lugar",
  "lugares_no_sabe",
  "agregar_carrera",
  "quitar_carrera",
  "no_sabe_carreras",
  "presiones",
  "cambiar_foco",
  "reaccion",
  "editar_nota",
  "sugerencia",
  "ir_fase",
  "finalista",
  "texto",
  "prioridades",
  "elegir",
  "porque_eleccion",
  "universidad",
  "primer_paso",
  "terminar",
] as const satisfies readonly Accion["tipo"][];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
const esDepartamento = (x: unknown): x is string => typeof x === "string" && /^[0-9]{2}$/.test(x);
const esProvincia = (x: unknown): x is string => typeof x === "string" && /^[0-9]{4}$/.test(x);

type Resultado = { error: string } | { evaluacion_id: string; accion: Accion };

/** Valida { evaluacion_id, tipo, … }. Devuelve el error en español o la acción limpia. */
export function validarAccion(cuerpo: unknown): Resultado {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) return { error: "La solicitud no es válida." };
  const b = cuerpo as Record<string, unknown>;
  if (!esUuid(b.evaluacion_id)) return { error: "Falta el identificador de tu evaluación o no es válido." };
  const ok = (accion: Accion): Resultado => ({ evaluacion_id: b.evaluacion_id as string, accion });

  switch (b.tipo) {
    case "residencia":
      if (!esProvincia(b.provincia)) return { error: "Elige la provincia donde vive tu familia." };
      return ok({ tipo: "residencia", provincia: b.provincia });
    case "agregar_lugar":
    case "quitar_lugar":
      if (!esDepartamento(b.departamento)) return { error: "Elige un departamento válido." };
      return ok({ tipo: b.tipo, departamento: b.departamento });
    case "lugares_no_sabe":
    case "no_sabe_carreras":
      if (b.valor !== undefined && typeof b.valor !== "boolean") return { error: "El valor debe ser verdadero o falso." };
      return ok({ tipo: b.tipo, valor: b.valor ?? true });
    case "agregar_carrera":
    case "quitar_carrera":
    case "cambiar_foco":
      if (!esUuid(b.carrera_id)) return { error: "Elige una carrera válida." };
      return ok({ tipo: b.tipo, carrera_id: b.carrera_id });
    case "presiones": {
      if (!Array.isArray(b.lista) || !b.lista.every((x) => typeof x === "string" && (PRESIONES as readonly string[]).includes(x))) {
        return { error: "Las presiones deben ser una lista con: familia, puntaje, dinero, amigos o nada." };
      }
      const lista = [...new Set(b.lista as Presion[])];
      if (lista.includes("nada") && lista.length > 1) return { error: "«Nada en especial» no se puede marcar junto con otras presiones." };
      return ok({ tipo: "presiones", lista });
    }
    case "reaccion":
      if (!esUuid(b.tarjeta_id)) return { error: "La tarjeta no es válida." };
      if (typeof b.valor !== "string") return { error: "Elige una reacción: me entusiasma, lo aceptaría o me desanimaría." };
      if (b.carrera_id !== undefined && !esUuid(b.carrera_id)) return { error: "La carrera no es válida." };
      return ok({ tipo: "reaccion", tarjeta_id: b.tarjeta_id, valor: b.valor, ...(b.carrera_id ? { carrera_id: b.carrera_id as string } : {}) });
    case "editar_nota": {
      if (!esUuid(b.nota_id)) return { error: "La nota no es válida." };
      if (b.resumen === undefined && b.valor === undefined) return { error: "Indica el texto o el valor nuevo de la nota." };
      if (b.resumen !== undefined && typeof b.resumen !== "string") return { error: "El texto de la nota no es válido." };
      if (b.valor !== undefined && typeof b.valor !== "string") return { error: "El valor de la nota no es válido." };
      const resumen = typeof b.resumen === "string" ? b.resumen.trim().replace(/\s+/g, " ") : undefined;
      if (resumen !== undefined && !resumen) return { error: "El texto de la nota no puede quedar vacío." };
      if (resumen !== undefined && resumen.length > MAX_RESUMEN_NOTA) {
        return { error: `El texto de la nota puede tener hasta ${MAX_RESUMEN_NOTA} caracteres.` };
      }
      return ok({
        tipo: "editar_nota",
        nota_id: b.nota_id,
        ...(resumen !== undefined ? { resumen } : {}),
        ...(typeof b.valor === "string" ? { valor: b.valor } : {}),
      });
    }
    case "sugerencia":
      if (typeof b.id !== "string" || !/^[a-z0-9_]{1,40}$/.test(b.id)) return { error: "La sugerencia no es válida." };
      if (typeof b.para !== "string" || !/^[a-z0-9_:-]{1,200}$/i.test(b.para)) {
        return { error: "Falta a qué pregunta responde la sugerencia. Recarga la página." };
      }
      return ok({ tipo: "sugerencia", id: b.id, para: b.para });
    case "ir_fase":
      if (b.fase !== 1 && b.fase !== 2 && b.fase !== 3 && b.fase !== 4 && b.fase !== 5) return { error: "La guía tiene las fases 1 a 5." };
      return ok({ tipo: "ir_fase", fase: b.fase });
    case "universidad":
      if (b.rol !== "primera" && b.rol !== "plan_b") return { error: "Indica si es para tu primera opción o tu plan B." };
      if (!esUuid(b.oferta_id)) return { error: "Elige una universidad válida." };
      return ok({ tipo: "universidad", rol: b.rol, oferta_id: b.oferta_id });
    case "primer_paso": {
      const texto = typeof b.texto === "string" ? b.texto.replace(/\s+/g, " ").trim() : "";
      if (!texto) return { error: "Escribe cuál será tu primer paso." };
      if (texto.length > MAX_RESUMEN_NOTA) return { error: `Puedes escribir hasta ${MAX_RESUMEN_NOTA} caracteres.` };
      return ok({ tipo: "primer_paso", texto });
    }
    case "finalista":
      if (!esUuid(b.carrera_id)) return { error: "Elige una carrera válida." };
      if (typeof b.valor !== "boolean") return { error: "Indica si la pones o la quitas de tu balanza." };
      return ok({ tipo: "finalista", carrera_id: b.carrera_id, valor: b.valor });
    case "prioridades": {
      if (!Array.isArray(b.lista) || !b.lista.every((x) => typeof x === "string" && (CRITERIOS as readonly string[]).includes(x))) {
        return { error: `Las prioridades deben ser una lista con: ${CRITERIOS.join(", ")}.` };
      }
      const lista = [...new Set(b.lista as Criterio[])];
      if (lista.length > MAX_PRIORIDADES) return { error: `Elige hasta ${MAX_PRIORIDADES} cosas que te importen.` };
      return ok({ tipo: "prioridades", lista });
    }
    case "elegir":
      if (!esUuid(b.carrera_id)) return { error: "Elige una carrera válida." };
      if (b.rol !== "primera" && b.rol !== "plan_b") return { error: "Indica si es tu primera opción o tu plan B." };
      return ok({ tipo: "elegir", carrera_id: b.carrera_id, rol: b.rol });
    case "porque_eleccion": {
      const resumen = typeof b.resumen === "string" ? b.resumen.replace(/\s+/g, " ").trim() : "";
      if (!resumen) return { error: "Escribe por qué la elegiste." };
      if (resumen.length > MAX_RESUMEN_NOTA) return { error: `Puedes escribir hasta ${MAX_RESUMEN_NOTA} caracteres.` };
      return ok({ tipo: "porque_eleccion", resumen });
    }
    case "texto": {
      if (typeof b.texto !== "string") return { error: "Escribe tu mensaje." };
      const texto = b.texto.replace(/\s+/g, " ").trim();
      if (!texto) return { error: "Escribe tu mensaje." };
      if (texto.length > MAX_TEXTO) return { error: `Tu mensaje puede tener hasta ${MAX_TEXTO} caracteres.` };
      return ok({ tipo: "texto", texto });
    }
    case "terminar":
      return ok({ tipo: "terminar" });
    default:
      return { error: `Acción desconocida. Usa una de: ${TIPOS_ACCION.join(", ")}.` };
  }
}
