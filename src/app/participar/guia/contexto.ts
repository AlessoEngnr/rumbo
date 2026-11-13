// Contexto de la pantalla de la guía: el estado que devuelve la API y cómo pedir acciones.
//
// Para que solo se redibuje lo que cambió:
//   - El estado vive en un almacén (Almacen) y cada componente se suscribe solo a la parte que lee
//     (useEstado, useOcupado, useOptimista…), con useSyncExternalStore.
//   - Al llegar un estado nuevo, conservar() reutiliza los objetos que no cambiaron: así una
//     parte igual a la anterior es el mismo objeto y su componente no se redibuja.
//   - El contexto (GuiaCtx) solo lleva funciones, que no cambian.
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import type { Accion } from "@/lib/guia-acciones";
import type { EstadoGuia, NotaVista } from "@/lib/guia-estado";
import type { RespuestaGeo } from "@/app/api/guia/geo/route";

export { conservar } from "@/lib/conservar";

export type Editando = { id: string; ctx: "rail" | "lienzo" } | null;

export type Instantanea = {
  estado: EstadoGuia;
  geo: RespuestaGeo["departamentos"] | null;
  errorGeo: boolean;
  /** Claves de los controles con una acción en curso. */
  enCurso: ReadonlySet<string>;
  /** clave → valor que se muestra mientras su acción está en curso (actualización optimista). */
  optimista: ReadonlyMap<string, unknown>;
  editando: Editando;
  /** Notas recién creadas: se resaltan un instante. */
  nuevas: ReadonlySet<string>;
};

export class Almacen {
  private actual: Instantanea;
  private oyentes = new Set<() => void>();
  constructor(inicial: Instantanea) {
    this.actual = inicial;
  }
  leer = () => this.actual;
  suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => {
      this.oyentes.delete(f);
    };
  };
  cambiar(parcial: Partial<Instantanea>) {
    this.actual = { ...this.actual, ...parcial };
    for (const f of this.oyentes) f();
  }
}

export type Guia = {
  almacen: Almacen;
  recargarGeo: () => void;
  /**
   * Envía la acción a POST /api/guia/accion (en cola, una a la vez) y redibuja con el
   * estado que vuelve. `clave` identifica el control: mientras está en curso, el mismo
   * control no se puede volver a enviar. Si la acción depende del estado (la lista de
   * presiones), se pasa una función que la arma con el estado más reciente al enviarla.
   * `optimista`: lo que el control muestra al instante (useOptimista); si la acción falla,
   * vuelve a lo que diga el servidor. Devuelve true si salió bien.
   */
  ejecutar: (accion: Accion | ((actual: EstadoGuia) => Accion), clave: string, optimista?: unknown) => Promise<boolean>;
  /** Mensaje de Rumbo solo en pantalla (p. ej. qué falta para avanzar). */
  avisarEnChat: (texto: string, tipo?: "ia" | "error") => void;
  setEditando: (e: Editando) => void;
  /** Intenta pasar a la fase 2; si falta algo, el chat lo explica. */
  avanzarFase2: () => void;
  /** Intenta pasar a la fase 3; si falta algo, el chat lo explica. */
  avanzarFase3: () => void;
  /** Intenta pasar a la fase 4; si falta algo, el chat lo explica. */
  avanzarFase4: () => void;
  /** Intenta pasar a la fase 5; si falta algo, el chat lo explica. */
  avanzarFase5: () => void;
  /** Envía un mensaje escrito a Rumbo (acción texto). Devuelve true si se envió bien. */
  enviarTexto: (texto: string) => Promise<boolean>;
  /** Intenta terminar la guía; si falta algo, el chat lo explica. */
  terminar: () => void;
};

export const GuiaCtx = createContext<Guia | null>(null);

/** Las acciones de la guía (no cambian: no redibujan a nadie). */
export function useGuia(): Guia {
  const g = useContext(GuiaCtx);
  if (!g) throw new Error("useGuia fuera de GuiaCtx");
  return g;
}

function useInstantanea<T>(sel: (s: Instantanea) => T): T {
  const { almacen } = useGuia();
  return useSyncExternalStore(almacen.suscribir, () => sel(almacen.leer()), () => sel(almacen.leer()));
}

/**
 * Una parte del estado. El selector debe devolver una parte tal cual (e.lugares) o un valor
 * simple (e.fase), nunca un objeto nuevo: con conservar(), una parte que no cambió es el
 * mismo objeto y el componente no se redibuja.
 */
export const useEstado = <T>(sel: (e: EstadoGuia) => T): T => useInstantanea((s) => sel(s.estado));
export const useGeo = () => useInstantanea((s) => s.geo);
export const useErrorGeo = () => useInstantanea((s) => s.errorGeo);
/** ¿Hay una acción en curso para este control? */
export const useOcupado = (clave: string) => useInstantanea((s) => s.enCurso.has(clave));
/** ¿Hay alguna acción en curso o en cola? */
export const useHayAccion = () => useInstantanea((s) => s.enCurso.size > 0);
/** Lo que el control muestra mientras su acción está en curso; undefined si no hay ninguna. */
export const useOptimista = <T>(clave: string) => useInstantanea((s) => s.optimista.get(clave) as T | undefined);
/** El último valor optimista entre los controles cuya clave empieza con `prefijo` (los chips de presión
 * comparten la lista: «Nada en especial» apaga a los demás). */
export const useOptimistaDe = <T>(prefijo: string) =>
  useInstantanea((s) => {
    let v: T | undefined;
    for (const [k, x] of s.optimista) if (k.startsWith(prefijo)) v = x as T;
    return v;
  });
export const useEditandoEsta = (id: string, ctx: "rail" | "lienzo") => useInstantanea((s) => s.editando?.id === id && s.editando.ctx === ctx);
export const useNueva = (id: string) => useInstantanea((s) => s.nuevas.has(id));

/** carrera_id → nombre (carreras en mente, focos y carreras de las familias). */
export function useNombreCarrera(): (id: string | null) => string {
  const familias = useEstado((e) => e.lienzo.fase1.familias);
  const enMente = useEstado((e) => e.carreras_en_mente);
  const focos = useEstado((e) => e.focos);
  const foco = useEstado((e) => e.lienzo.fase2?.foco ?? null);
  const candidatas = useEstado((e) => e.lienzo.fase3?.candidatas ?? null);
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const f of familias) for (const c of f.carreras) m.set(c.id, c.nombre);
    for (const c of enMente) m.set(c.id, c.nombre);
    for (const f of focos) m.set(f.carrera_id, f.nombre);
    for (const c of candidatas ?? []) m.set(c.id, c.nombre);
    if (foco) m.set(foco.id, foco.nombre);
    return (id) => (id ? (m.get(id) ?? "Carrera") : "Carrera");
  }, [familias, enMente, focos, foco, candidatas]);
}

export const notasDe = (notas: NotaVista[], tipo: NotaVista["tipo"]) => notas.filter((n) => n.tipo === tipo);
