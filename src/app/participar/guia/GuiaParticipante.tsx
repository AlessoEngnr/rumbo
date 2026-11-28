"use client";

// Pantalla de la guía (HU10, sección 5 de docs/guia-ia.md), según el prototipo
// docs/prototipo/rumbo-guia-prototipo.html: «Lo que sé de ti» a la izquierda, la fase en el
// centro y el chat a la derecha (≥1280 px); centro + chat con la izquierda deslizable
// (900–1279 px); pestañas Chat · Fase · Sobre ti (<900 px).
//
// Todo el estado viene de la API: cada acción va a POST /api/guia/accion, en cola (una a
// la vez, para que el servidor nunca reciba dos cambios del mismo alumno cruzados). El estado
// que vuelve se guarda en un almacén (contexto.ts) reutilizando lo que no cambió, y cada zona
// (izquierda, lienzo, chat) se redibuja solo si cambió lo que ella muestra.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AvisoSoloEspanol } from "@/components/Idioma";
import StepsBar from "@/components/StepsBar";
import { Aviso, Flecha, useEvaluacionId } from "@/components/Participante";
import type { Accion } from "@/lib/guia-acciones";
import type { EstadoGuia } from "@/lib/guia-estado";
import { SUGERENCIA_VENCIDA, lista } from "@/lib/guia-textos";
import type { RespuestaGeo } from "@/app/api/guia/geo/route";
import Chat, { type MensajeLocal } from "./Chat";
import { Almacen, GuiaCtx, conservar, useEstado, useGuia, type Guia, type Instantanea } from "./contexto";
import Fase1 from "./Fase1";
import Fase2 from "./Fase2";
import Fase3 from "./Fase3";
import Fase4 from "./Fase4";
import Fase5 from "./Fase5";
import Rail from "./Rail";

const SIN_CONEXION = "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.";
const ERROR_GENERICO = "Ocurrió un problema. Intenta de nuevo.";
const RESALTE_MS = 1600;

type Carga =
  | { fase: "cargando" }
  | { fase: "aviso"; titulo: string; texto: string; href: string; accion: string }
  | { fase: "error"; mensaje: string }
  | { fase: "listo" };

type Pestana = "chat" | "fase" | "ti";

const esMovil = () => typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches;

/** Mensaje de error de la API; si trae «faltan» (ir_fase, terminar), los nombra. */
function textoError(json: { error?: string; faltan?: { etiqueta: string }[] }) {
  const base = json.error ?? ERROR_GENERICO;
  return json.faltan?.length ? `${base} Falta: ${lista(json.faltan.map((f) => f.etiqueta))}.` : base;
}

async function pedirEstado(id: string): Promise<{ carga: Carga; estado?: EstadoGuia }> {
  let res: Response;
  try {
    res = await fetch(`/api/guia/estado?evaluacion=${encodeURIComponent(id)}`);
  } catch {
    return { carga: { fase: "error", mensaje: SIN_CONEXION } };
  }
  const json = await res.json().catch(() => ({}));
  if (res.ok) return { carga: { fase: "listo" }, estado: json as EstadoGuia };
  if (res.status === 409 && json.paso === "test") {
    return { carga: { fase: "aviso", titulo: "Primero completa el mini test", texto: json.error, href: "/participar/test", accion: "Ir al mini test" } };
  }
  if (res.status === 409) {
    // Evaluación cerrada (encuesta enviada o excluida): la guía ya no se puede abrir.
    return { carga: { fase: "aviso", titulo: "Tu guía ya no está abierta", texto: json.error ?? ERROR_GENERICO, href: "/", accion: "Ir al inicio" } };
  }
  if (res.status === 404) {
    return {
      carga: { fase: "aviso", titulo: "Primero regístrate", texto: json.error ?? "No encontramos tu registro.", href: "/participar", accion: "Ir al registro" },
    };
  }
  return { carga: { fase: "error", mensaje: json.error ?? ERROR_GENERICO } };
}

// Hasta que llega el primer estado no se dibuja nada que lo lea.
const VACIO: Instantanea = {
  estado: null as unknown as EstadoGuia,
  geo: null,
  errorGeo: false,
  enCurso: new Set(),
  optimista: new Map(),
  editando: null,
  nuevas: new Set(),
};

export default function GuiaParticipante() {
  const evaluacionId = useEvaluacionId();
  const router = useRouter();
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [almacen] = useState(() => new Almacen(VACIO));
  const hayEstado = useSyncExternalStore(almacen.suscribir, () => !!almacen.leer().estado, () => false);

  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const [locales, setLocales] = useState<MensajeLocal[]>([]);
  const idLocal = useRef(0);
  const resalte = useRef<number | undefined>(undefined);

  const [pestana, setPestana] = useState<Pestana>("chat");
  const pestanaRef = useRef<Pestana>("chat");
  const [noLeidos, setNoLeidos] = useState(0);
  const [railAbierto, setRailAbierto] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);

  const cambiarPestana = useCallback((p: Pestana) => {
    pestanaRef.current = p;
    setPestana(p);
    if (p === "chat") setNoLeidos(0);
  }, []);

  /** Guarda el estado nuevo reutilizando lo que no cambió; resalta las notas nuevas y cuenta los mensajes sin leer en móvil. */
  const aplicar = useCallback(
    (llega: EstadoGuia) => {
      const prev = almacen.leer().estado as EstadoGuia | null;
      if (prev) {
        const viejas = new Set(prev.notas.map((n) => n.id));
        const recien = llega.notas.filter((n) => !viejas.has(n.id)).map((n) => n.id);
        if (recien.length) {
          almacen.cambiar({ nuevas: new Set(recien) });
          window.clearTimeout(resalte.current);
          resalte.current = window.setTimeout(() => almacen.cambiar({ nuevas: new Set() }), RESALTE_MS);
        }
        const vistos = new Set(prev.mensajes.map((m) => m.id));
        const nuevosIa = llega.mensajes.filter((m) => m.rol === "ia" && !vistos.has(m.id)).length;
        if (nuevosIa && esMovil() && pestanaRef.current !== "chat") setNoLeidos((n) => n + nuevosIa);
        if (prev.fase !== llega.fase) stageRef.current?.scrollTo({ top: 0 });
      }
      almacen.cambiar({ estado: prev ? conservar(prev, llega) : llega });
    },
    [almacen],
  );

  const avisarEnChat = useCallback(
    (texto: string, tipo: "ia" | "error" = "ia") => {
      const e = almacen.leer().estado as EstadoGuia | null;
      setLocales((ls) => [
        ...ls,
        { id: `local-${++idLocal.current}`, fase: e?.fase ?? 1, texto, tipo, despuesDe: e?.mensajes.at(-1)?.id ?? null },
      ]);
      // En móvil la explicación está en el chat: se muestra.
      if (esMovil()) cambiarPestana("chat");
    },
    [almacen, cambiarPestana],
  );

  const ejecutar = useCallback<Guia["ejecutar"]>(
    (accion, clave, optimista) => {
      const s = almacen.leer();
      if (s.enCurso.has(clave)) return Promise.resolve(false);
      const optimistas = new Map(s.optimista);
      if (optimista !== undefined) optimistas.set(clave, optimista);
      almacen.cambiar({ enCurso: new Set(s.enCurso).add(clave), optimista: optimistas });
      // Al terminar (bien o mal), el control vuelve a mostrar lo que diga el servidor.
      const soltar = () => {
        const t = almacen.leer();
        const enCurso = new Set(t.enCurso);
        enCurso.delete(clave);
        const opt = new Map(t.optimista);
        opt.delete(clave);
        almacen.cambiar({ enCurso, optimista: opt });
      };
      const tarea = cola.current.then(async () => {
        const actual = almacen.leer().estado as EstadoGuia | null;
        if (!actual) {
          soltar();
          return false;
        }
        const a: Accion = typeof accion === "function" ? accion(actual) : accion;
        // Una sugerencia que quedó en cola detrás de otra acción puede ser de una pregunta que ya
        // cambió: no se envía (el servidor también la rechazaría).
        if (a.tipo === "sugerencia" && a.para !== actual.siguiente.clave) {
          avisarEnChat(SUGERENCIA_VENCIDA);
          soltar();
          return false;
        }
        try {
          const res = await fetch("/api/guia/accion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ evaluacion_id: actual.evaluacion_id, ...a }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            avisarEnChat(textoError(json), "error");
            return false;
          }
          // La acción trae solo sus mensajes nuevos: se añaden a los que ya están en pantalla.
          const recibido = json as EstadoGuia;
          const previos = (almacen.leer().estado as EstadoGuia | null)?.mensajes ?? [];
          const vistos = new Set(previos.map((m) => m.id));
          aplicar({ ...recibido, mensajes: [...previos, ...recibido.mensajes.filter((m) => !vistos.has(m.id))] });
          if (recibido.redirigir) router.push(recibido.redirigir);
          return true;
        } catch {
          avisarEnChat(SIN_CONEXION, "error");
          return false;
        } finally {
          soltar();
        }
      });
      cola.current = tarea.catch(() => undefined);
      return tarea;
    },
    [almacen, aplicar, avisarEnChat, router],
  );

  const avanzarFase2 = useCallback(() => {
    const e = almacen.leer().estado as EstadoGuia | null;
    if (!e || e.fase === 2) return;
    if (!e.avance.fase1.ok) {
      avisarEnChat(`Antes de avanzar, completemos lo pendiente de esta fase. Falta: ${lista(e.avance.fase1.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "ir_fase", fase: 2 }, "ir_fase:2");
  }, [almacen, avisarEnChat, ejecutar]);

  const avanzarFase3 = useCallback(() => {
    const e = almacen.leer().estado as EstadoGuia | null;
    if (!e || e.fase === 3) return;
    if (e.fase < 2) {
      avisarEnChat("Primero pasemos a la fase 2 · Conoce la realidad.");
      return;
    }
    if (!e.avance.fase2.ok) {
      avisarEnChat(`Antes de ver otras carreras, completemos lo pendiente de las tuyas. Falta: ${lista(e.avance.fase2.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    // La primera vez Rumbo busca las carreras sugeridas: puede tardar unos segundos.
    void ejecutar({ tipo: "ir_fase", fase: 3 }, "ir_fase:3");
  }, [almacen, avisarEnChat, ejecutar]);

  const avanzarFase4 = useCallback(() => {
    const e = almacen.leer().estado as EstadoGuia | null;
    if (!e || e.fase === 4) return;
    if (e.fase < 3) {
      avisarEnChat("Primero pasemos a la fase 3 · Abre y elige.");
      return;
    }
    if (!e.avance.fase3.ok) {
      avisarEnChat(`Antes de ponerlas en la balanza, completemos lo pendiente. Falta: ${lista(e.avance.fase3.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "ir_fase", fase: 4 }, "ir_fase:4");
  }, [almacen, avisarEnChat, ejecutar]);

  const avanzarFase5 = useCallback(() => {
    const e = almacen.leer().estado as EstadoGuia | null;
    if (!e || e.fase === 5) return;
    if (e.fase < 4) {
      avisarEnChat("Primero pasemos a la fase 4 · Pon en la balanza.");
      return;
    }
    if (!e.avance.fase4.ok) {
      avisarEnChat(`Antes de armar tu plan, completemos lo pendiente. Falta: ${lista(e.avance.fase4.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "ir_fase", fase: 5 }, "ir_fase:5");
  }, [almacen, avisarEnChat, ejecutar]);

  const terminar = useCallback(() => {
    const e = almacen.leer().estado as EstadoGuia | null;
    if (!e) return;
    if (e.fase < 5) {
      avisarEnChat("Primero pasemos a la fase 5 · Tu plan.");
      return;
    }
    if (!e.avance.fase5.ok) {
      avisarEnChat(`Antes de terminar, completemos lo pendiente. Falta: ${lista(e.avance.fase5.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "terminar" }, "terminar");
  }, [almacen, avisarEnChat, ejecutar]);

  /** El mensaje del alumno se ve al instante; al llegar la respuesta lo reemplaza el guardado. */
  const enviarTexto = useCallback<Guia["enviarTexto"]>(
    async (texto) => {
      const e = almacen.leer().estado as EstadoGuia | null;
      if (!e) return false;
      const id = `local-${++idLocal.current}`;
      setLocales((ls) => [...ls, { id, fase: e.fase, texto, tipo: "tu", despuesDe: e.mensajes.at(-1)?.id ?? null }]);
      const ok = await ejecutar({ tipo: "texto", texto }, `texto:${id}`);
      setLocales((ls) => ls.filter((m) => m.id !== id));
      return ok;
    },
    [almacen, ejecutar],
  );

  // Carga inicial del estado y de los departamentos.
  useEffect(() => {
    if (!evaluacionId) return;
    let vivo = true;
    void pedirEstado(evaluacionId).then(({ carga: c, estado: e }) => {
      if (!vivo) return;
      if (e) aplicar(e);
      setCarga(c);
    });
    return () => {
      vivo = false;
    };
  }, [evaluacionId, aplicar]);

  const pedirGeo = useCallback(
    () =>
      fetch("/api/guia/geo")
        .then((r) => (r.ok ? (r.json() as Promise<RespuestaGeo>) : Promise.reject(new Error())))
        .then((j) => almacen.cambiar({ geo: j.departamentos }))
        .catch(() => almacen.cambiar({ errorGeo: true })),
    [almacen],
  );
  const recargarGeo = useCallback(() => {
    almacen.cambiar({ errorGeo: false });
    void pedirGeo();
  }, [almacen, pedirGeo]);
  useEffect(() => {
    if (evaluacionId) void pedirGeo();
  }, [evaluacionId, pedirGeo]);

  // Panel «Lo que sé de ti» en tableta: Escape lo cierra; al abrir, el foco entra al panel.
  useEffect(() => {
    if (!railAbierto) return;
    // Espera a que el panel deje de estar oculto (visibility) para poder enfocarlo.
    const t = window.setTimeout(() => railRef.current?.querySelector<HTMLButtonElement>("button")?.focus(), 60);
    const cerrar = (ev: KeyboardEvent) => ev.key === "Escape" && setRailAbierto(false);
    window.addEventListener("keydown", cerrar);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", cerrar);
    };
  }, [railAbierto]);

  const setEditando = useCallback<Guia["setEditando"]>((editando) => almacen.cambiar({ editando }), [almacen]);
  const cerrarRail = useCallback(() => setRailAbierto(false), []);

  // Solo funciones: no cambia y no redibuja a nadie.
  const valor = useMemo<Guia>(
    () => ({ almacen, recargarGeo, ejecutar, avisarEnChat, setEditando, avanzarFase2, avanzarFase3, avanzarFase4, avanzarFase5, enviarTexto, terminar }),
    [almacen, recargarGeo, ejecutar, avisarEnChat, setEditando, avanzarFase2, avanzarFase3, avanzarFase4, avanzarFase5, enviarTexto, terminar],
  );

  // ---------- Pantallas previas ----------
  if (evaluacionId === null) {
    return (
      <Aviso
        titulo="Primero regístrate"
        texto="No encontramos tu registro en este navegador. Empieza desde el consentimiento para obtener tu código."
        href="/participar"
        accion="Ir al registro"
      />
    );
  }
  if (carga.fase === "aviso") return <Aviso titulo={carga.titulo} texto={carga.texto} href={carga.href} accion={carga.accion} />;
  if (carga.fase !== "listo" || !hayEstado) {
    return (
      <div className="wrap narrow">
        <StepsBar actual={5} idioma="es" />
        <section className="card" aria-live="polite">
          {carga.fase === "error" ? (
            <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
              <div>{carga.mensaje}</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!evaluacionId) return;
                  setCarga({ fase: "cargando" });
                  void pedirEstado(evaluacionId).then(({ carga: c, estado: e }) => {
                    if (e) aplicar(e);
                    setCarga(c);
                  });
                }}
              >
                Reintentar
              </button>
            </div>
          ) : (
            <p className="muted">Cargando tu guía…</p>
          )}
        </section>
      </div>
    );
  }

  return (
    <GuiaCtx.Provider value={valor}>
      <h1 className="sr">Rumbo: tu guía de orientación vocacional</h1>
      <div className="gu-app" data-tab={pestana}>
        <aside ref={railRef} id="gu-rail" className={`gu-rail${railAbierto ? " abierto" : ""}`} aria-label="Lo que sé de ti">
          <Rail onCerrar={railAbierto ? cerrarRail : undefined} />
        </aside>
        {railAbierto && <div className="gu-velo" aria-hidden="true" onClick={cerrarRail} />}

        <section ref={stageRef} className="gu-stage" aria-label="Fase actual">
          <div className="gu-flujo">
            <StepsBar actual={5} idioma="es" />
            <AvisoSoloEspanol />
          </div>
          <div className="gu-barra-fases">
            <button
              type="button"
              className="gu-btn-rail"
              aria-expanded={railAbierto}
              aria-controls="gu-rail"
              onClick={() => setRailAbierto(!railAbierto)}
            >
              Lo que sé de ti
            </button>
            <Fases />
          </div>
          <Lienzo />
        </section>

        <aside className="gu-chat" aria-label="Conversación con Rumbo">
          <Chat locales={locales} />
        </aside>
      </div>

      <Pestanas pestana={pestana} noLeidos={noLeidos} cambiar={cambiarPestana} />
    </GuiaCtx.Provider>
  );
}

const PASOS = [
  { n: 1 as const, t: "Punto de partida" },
  { n: 2 as const, t: "Conoce la realidad" },
  { n: 3 as const, t: "Abre y elige" },
  { n: 4 as const, t: "Pon en la balanza" },
  { n: 5 as const, t: "Tu plan" },
];

/** Barra de fases: solo se redibuja si cambia la fase o si la guía termina. */
const Fases = memo(function Fases() {
  const { ejecutar, avanzarFase2, avanzarFase3, avanzarFase4, avanzarFase5 } = useGuia();
  const fase = useEstado((e) => e.fase);
  const faseMax = useEstado((e) => e.fase_max);
  const terminada = useEstado((e) => e.terminada);
  return (
    <nav className="gu-stepper" aria-label="Fases de la guía">
      {PASOS.map(({ n, t }) => {
        const actual = !terminada && fase === n;
        const hecho = terminada || (n !== fase && n <= faseMax);
        return (
          <button
            key={n}
            type="button"
            className={`gu-paso${actual ? " actual" : hecho ? " hecho" : ""}`}
            aria-current={actual ? "step" : undefined}
            disabled={terminada}
            onClick={() => {
              if (actual) return;
              if (n === 1) void ejecutar({ tipo: "ir_fase", fase: 1 }, "ir_fase:1");
              else if (n === 2) {
                // Hacia atrás se vuelve directo; hacia adelante, se revisa lo que falta.
                if (fase > 2) void ejecutar({ tipo: "ir_fase", fase: 2 }, "ir_fase:2");
                else avanzarFase2();
              } else if (n === 3) {
                if (fase > 3) void ejecutar({ tipo: "ir_fase", fase: 3 }, "ir_fase:3");
                else avanzarFase3();
              } else if (n === 4) {
                if (fase > 4) void ejecutar({ tipo: "ir_fase", fase: 4 }, "ir_fase:4");
                else avanzarFase4();
              } else avanzarFase5();
            }}
          >
            <span className="gu-linea" />
            <span className="gu-et">
              <b>{n}</b>
              <span>{t}</span>
            </span>
          </button>
        );
      })}
      <div className={`gu-paso${terminada ? " actual" : ""}`} aria-current={terminada ? "step" : undefined}>
        <span className="gu-linea" />
        <span className="gu-et">
          <span className="gu-et-cierre">Cierre</span>
        </span>
      </div>
    </nav>
  );
});

/** El lienzo de la fase en pantalla. */
const Lienzo = memo(function Lienzo() {
  const fase = useEstado((e) => e.fase);
  const terminada = useEstado((e) => e.terminada);
  return terminada ? <Terminada /> : fase === 1 ? <Fase1 /> : fase === 2 ? <Fase2 /> : fase === 3 ? <Fase3 /> : fase === 4 ? <Fase4 /> : <Fase5 />;
});

const Pestanas = memo(function Pestanas({ pestana, noLeidos, cambiar }: { pestana: Pestana; noLeidos: number; cambiar: (p: Pestana) => void }) {
  const fase = useEstado((e) => e.fase);
  return (
    <div className="gu-mtabs" role="tablist" aria-label="Secciones de la guía">
      {(
        [
          ["chat", "Chat"],
          ["fase", `Fase ${fase}/5`],
          ["ti", "Sobre ti"],
        ] as const
      ).map(([p, t]) => (
        <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => cambiar(p)}>
          {t}
          {p === "chat" && noLeidos > 0 && (
            <span className="gu-badge" aria-label={`${noLeidos} mensajes nuevos`}>
              {noLeidos}
            </span>
          )}
        </button>
      ))}
    </div>
  );
});

function Terminada() {
  const cierre = useEstado((e) => e.cierre);
  return (
    <div className="gu-fase">
      <div className="gu-cierre">
        <h2>Ya terminaste la guía</h2>
        {cierre && <p>{cierre.texto}</p>}
        <p className="gu-nota-p">Tus respuestas quedaron guardadas. Sigue con la encuesta.</p>
        <div>
          <Link href="/participar/encuesta" className="btn btn-primary">
            Ir a la encuesta <Flecha />
          </Link>
        </div>
      </div>
    </div>
  );
}
