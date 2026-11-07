"use client";

// Pantalla de la guía (HU10, sección 5 de docs/guia-ia.md), según el prototipo
// docs/prototipo/rumbo-guia-prototipo.html: «Lo que sé de ti» a la izquierda, la fase en el
// centro y el chat a la derecha (≥1280 px); centro + chat con la izquierda deslizable
// (900–1279 px); pestañas Chat · Fase · Sobre ti (<900 px).
//
// Todo el estado viene de la API: cada acción va a POST /api/guia/accion, en cola (una a
// la vez, para que el servidor nunca reciba dos cambios del mismo alumno cruzados), y la
// pantalla se redibuja con el estado completo que vuelve.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StepsBar from "@/components/StepsBar";
import { Aviso, Flecha, useEvaluacionId } from "@/components/Participante";
import type { Accion } from "@/lib/guia-acciones";
import type { EstadoGuia } from "@/lib/guia-estado";
import { lista } from "@/lib/guia-textos";
import type { RespuestaGeo } from "@/app/api/guia/geo/route";
import Chat, { type MensajeLocal } from "./Chat";
import { GuiaCtx, useGuia, type Editando, type Guia } from "./contexto";
import Fase1 from "./Fase1";
import Fase2 from "./Fase2";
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

export default function GuiaParticipante() {
  const evaluacionId = useEvaluacionId();
  const router = useRouter();
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [estado, setEstado] = useState<EstadoGuia | null>(null);
  const estadoRef = useRef<EstadoGuia | null>(null);

  const [geo, setGeo] = useState<RespuestaGeo["departamentos"] | null>(null);
  const [errorGeo, setErrorGeo] = useState(false);

  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(new Set());
  const enCursoRef = useRef(new Set<string>());
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  const [locales, setLocales] = useState<MensajeLocal[]>([]);
  const idLocal = useRef(0);
  const [nuevas, setNuevas] = useState<ReadonlySet<string>>(new Set());
  const resalte = useRef<number | undefined>(undefined);
  const [editando, setEditando] = useState<Editando>(null);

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

  /** Redibuja con el estado nuevo: resalta las notas nuevas y cuenta los mensajes sin leer en móvil. */
  const aplicar = useCallback((nuevo: EstadoGuia) => {
    const prev = estadoRef.current;
    if (prev) {
      const viejas = new Set(prev.notas.map((n) => n.id));
      const recien = nuevo.notas.filter((n) => !viejas.has(n.id)).map((n) => n.id);
      if (recien.length) {
        setNuevas(new Set(recien));
        window.clearTimeout(resalte.current);
        resalte.current = window.setTimeout(() => setNuevas(new Set()), RESALTE_MS);
      }
      const vistos = new Set(prev.mensajes.map((m) => m.id));
      const nuevosIa = nuevo.mensajes.filter((m) => m.rol === "ia" && !vistos.has(m.id)).length;
      if (nuevosIa && esMovil() && pestanaRef.current !== "chat") setNoLeidos((n) => n + nuevosIa);
      if (prev.fase !== nuevo.fase) stageRef.current?.scrollTo({ top: 0 });
    }
    estadoRef.current = nuevo;
    setEstado(nuevo);
  }, []);

  const avisarEnChat = useCallback(
    (texto: string, tipo: "ia" | "error" = "ia") => {
      const e = estadoRef.current;
      setLocales((ls) => [
        ...ls,
        { id: `local-${++idLocal.current}`, fase: e?.fase ?? 1, texto, tipo, despuesDe: e?.mensajes.at(-1)?.id ?? null },
      ]);
      // En móvil la explicación está en el chat: se muestra.
      if (esMovil()) cambiarPestana("chat");
    },
    [cambiarPestana],
  );

  const ejecutar = useCallback<Guia["ejecutar"]>(
    (accion, clave) => {
      if (enCursoRef.current.has(clave)) return Promise.resolve(false);
      enCursoRef.current.add(clave);
      setEnCurso(new Set(enCursoRef.current));
      const tarea = cola.current.then(async () => {
        const actual = estadoRef.current;
        if (!actual) return false;
        const a: Accion = typeof accion === "function" ? accion(actual) : accion;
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
          const nuevo = json as EstadoGuia;
          aplicar(nuevo);
          if (nuevo.redirigir) router.push(nuevo.redirigir);
          return true;
        } catch {
          avisarEnChat(SIN_CONEXION, "error");
          return false;
        } finally {
          enCursoRef.current.delete(clave);
          setEnCurso(new Set(enCursoRef.current));
        }
      });
      cola.current = tarea.catch(() => undefined);
      return tarea;
    },
    [aplicar, avisarEnChat, router],
  );

  const avanzarFase2 = useCallback(() => {
    const e = estadoRef.current;
    if (!e) return;
    if (e.fase === 2) return;
    if (!e.avance.fase1.ok) {
      avisarEnChat(`Antes de avanzar, completemos lo pendiente de esta fase. Falta: ${lista(e.avance.fase1.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "ir_fase", fase: 2 }, "ir_fase:2");
  }, [avisarEnChat, ejecutar]);

  const terminar = useCallback(() => {
    const e = estadoRef.current;
    if (!e) return;
    if (e.fase < 2) {
      avisarEnChat("Primero pasemos a la fase 2 · Conoce la realidad.");
      return;
    }
    if (!e.avance.fase2.ok) {
      avisarEnChat(`Antes de terminar, completemos lo pendiente de tus carreras. Falta: ${lista(e.avance.fase2.faltan.map((f) => f.etiqueta))}.`);
      return;
    }
    void ejecutar({ tipo: "terminar" }, "terminar");
  }, [avisarEnChat, ejecutar]);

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
        .then((j) => setGeo(j.departamentos))
        .catch(() => setErrorGeo(true)),
    [],
  );
  const cargarGeo = useCallback(() => {
    setErrorGeo(false);
    void pedirGeo();
  }, [pedirGeo]);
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

  const nombres = useMemo(() => {
    const m = new Map<string, string>();
    if (!estado) return m;
    for (const f of estado.lienzo.fase1.familias) for (const c of f.carreras) m.set(c.id, c.nombre);
    for (const c of estado.carreras_en_mente) m.set(c.id, c.nombre);
    for (const f of estado.focos) m.set(f.carrera_id, f.nombre);
    if (estado.lienzo.fase2) m.set(estado.lienzo.fase2.foco.id, estado.lienzo.fase2.foco.nombre);
    return m;
  }, [estado]);

  const ocupado = useCallback((clave: string) => enCurso.has(clave), [enCurso]);

  const valor = useMemo<Guia | null>(
    () =>
      estado && {
        estado,
        geo,
        errorGeo,
        recargarGeo: cargarGeo,
        ejecutar,
        ocupado,
        avisarEnChat,
        editando,
        setEditando,
        nuevas,
        nombreCarrera: (id) => (id ? (nombres.get(id) ?? "Carrera") : "Carrera"),
        avanzarFase2,
        terminar,
      },
    [estado, geo, errorGeo, cargarGeo, ejecutar, ocupado, avisarEnChat, editando, nuevas, nombres, avanzarFase2, terminar],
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
  if (carga.fase !== "listo" || !estado) {
    return (
      <div className="wrap narrow">
        <StepsBar actual={5} />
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

  const e = estado;
  const pasos = [
    { n: 1 as const, t: "Punto de partida" },
    { n: 2 as const, t: "Conoce la realidad" },
  ];

  return (
    <GuiaCtx.Provider value={valor}>
      <h1 className="sr">Rumbo: tu guía de orientación vocacional</h1>
      <div className="gu-app" data-tab={pestana}>
        <aside ref={railRef} id="gu-rail" className={`gu-rail${railAbierto ? " abierto" : ""}`} aria-label="Lo que sé de ti">
          <Rail onCerrar={railAbierto ? () => setRailAbierto(false) : undefined} />
        </aside>
        {railAbierto && <div className="gu-velo" aria-hidden="true" onClick={() => setRailAbierto(false)} />}

        <section ref={stageRef} className="gu-stage" aria-label="Fase actual">
          <div className="gu-flujo">
            <StepsBar actual={5} />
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
            <nav className="gu-stepper" aria-label="Fases de la guía">
              {pasos.map(({ n, t }) => {
                const actual = !e.terminada && e.fase === n;
                const hecho = e.terminada || n < e.fase || (n === 2 && e.fase_max >= 2 && e.fase !== 2);
                return (
                  <button
                    key={n}
                    type="button"
                    className={`gu-paso${actual ? " actual" : hecho ? " hecho" : ""}`}
                    aria-current={actual ? "step" : undefined}
                    disabled={e.terminada}
                    onClick={() => {
                      if (actual) return;
                      if (n === 1) void ejecutar({ tipo: "ir_fase", fase: 1 }, "ir_fase:1");
                      else avanzarFase2();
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
              <div className={`gu-paso${e.terminada ? " actual" : ""}`} aria-current={e.terminada ? "step" : undefined}>
                <span className="gu-linea" />
                <span className="gu-et">
                  <span className="gu-et-cierre">Cierre</span>
                </span>
              </div>
            </nav>
          </div>
          {e.terminada ? <Terminada /> : e.fase === 1 ? <Fase1 /> : <Fase2 />}
        </section>

        <aside className="gu-chat" aria-label="Conversación con Rumbo">
          <Chat locales={locales} escribiendo={enCurso.size > 0} />
        </aside>
      </div>

      <div className="gu-mtabs" role="tablist" aria-label="Secciones de la guía">
        {(
          [
            ["chat", "Chat"],
            ["fase", `Fase ${e.fase}/2`],
            ["ti", "Sobre ti"],
          ] as const
        ).map(([p, t]) => (
          <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => cambiarPestana(p)}>
            {t}
            {p === "chat" && noLeidos > 0 && (
              <span className="gu-badge" aria-label={`${noLeidos} mensajes nuevos`}>
                {noLeidos}
              </span>
            )}
          </button>
        ))}
      </div>
    </GuiaCtx.Provider>
  );
}

function Terminada() {
  const { estado: e } = useGuia();
  return (
    <div className="gu-fase">
      <div className="gu-cierre">
        <h2>Ya terminaste la guía</h2>
        {e.cierre && <p>{e.cierre.texto}</p>}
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
