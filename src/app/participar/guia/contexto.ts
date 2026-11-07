// Contexto de la pantalla de la guía: el estado que devuelve la API y cómo pedir acciones.
import { createContext, useContext } from "react";
import type { Accion } from "@/lib/guia-acciones";
import type { EstadoGuia, NotaVista } from "@/lib/guia-estado";
import type { RespuestaGeo } from "@/app/api/guia/geo/route";

export type Editando = { id: string; ctx: "rail" | "lienzo" } | null;

export type Guia = {
  estado: EstadoGuia;
  geo: RespuestaGeo["departamentos"] | null;
  errorGeo: boolean;
  recargarGeo: () => void;
  /**
   * Envía la acción a POST /api/guia/accion (en cola, una a la vez) y redibuja con el
   * estado que vuelve. `clave` identifica el control: mientras está en curso, el mismo
   * control no se puede volver a enviar. Si la acción depende del estado (la lista de
   * presiones), se pasa una función que la arma con el estado más reciente al enviarla.
   * Devuelve true si salió bien.
   */
  ejecutar: (accion: Accion | ((actual: EstadoGuia) => Accion), clave: string) => Promise<boolean>;
  /** ¿Hay una acción en curso para este control? */
  ocupado: (clave: string) => boolean;
  /** Mensaje de Rumbo solo en pantalla (p. ej. qué falta para avanzar). */
  avisarEnChat: (texto: string, tipo?: "ia" | "error") => void;
  editando: Editando;
  setEditando: (e: Editando) => void;
  /** Notas recién creadas: se resaltan un instante. */
  nuevas: ReadonlySet<string>;
  /** carrera_id → nombre (carreras en mente, focos y carreras de las familias). */
  nombreCarrera: (id: string | null) => string;
  /** Intenta pasar a la fase 2; si falta algo, el chat lo explica. */
  avanzarFase2: () => void;
  /** Intenta terminar la guía; si falta algo, el chat lo explica. */
  terminar: () => void;
};

export const GuiaCtx = createContext<Guia | null>(null);

export function useGuia(): Guia {
  const g = useContext(GuiaCtx);
  if (!g) throw new Error("useGuia fuera de GuiaCtx");
  return g;
}

export const notasDe = (e: EstadoGuia, tipo: NotaVista["tipo"]) => e.notas.filter((n) => n.tipo === tipo);
