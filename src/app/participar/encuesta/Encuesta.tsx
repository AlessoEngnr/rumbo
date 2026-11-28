"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useIdioma } from "@/components/Idioma";
import StepsBar from "@/components/StepsBar";
import {
  ESCALA_MAX,
  ESCALA_MIN,
  EXTREMOS_SUS,
  EXTREMOS_SUS_EN,
  EXTREMOS_UTILIDAD,
  EXTREMOS_UTILIDAD_EN,
  PREGUNTA_UTILIDAD,
  PREGUNTA_UTILIDAD_EN,
  SUS_ITEMS,
  SUS_ITEMS_EN,
  TOTAL_SUS,
  borradorVacio,
  borrarBorrador,
  faltantes,
  guardarBorrador,
  leerBorrador,
  type Borrador,
  type EstadoEncuesta,
  type RespuestaEncuesta,
  type SolicitudEncuesta,
} from "@/lib/encuesta";
import type { Textos } from "@/lib/idioma";
import { CLAVE_EVALUACION } from "@/lib/registro";

type Estado =
  | { fase: "cargando" }
  | { fase: "error-carga"; mensaje: string }
  | { fase: "sin-perfil" }
  | { fase: "sin-guia" }
  | { fase: "cerrada" } // excluida por el evaluador
  | { fase: "formulario" }
  | { fase: "terminada"; codigo: string };

const VALORES = Array.from({ length: ESCALA_MAX - ESCALA_MIN + 1 }, (_, i) => ESCALA_MIN + i);
// Errores propios (sin mensaje del servidor): se traducen al mostrarlos.
const SIN_CONEXION = "__sin_conexion";
const PROBLEMA = "__problema";
const NO_ENVIO = "__no_envio";

// Textos de la encuesta en español e inglés (botón ES / EN). En inglés, el SUS es el original de
// Brooke (1996); las respuestas se guardan por posición (i1 … i10), igual en ambos idiomas.
const T = {
  es: {
    sus: SUS_ITEMS as readonly string[],
    extremosSus: EXTREMOS_SUS as readonly [string, string],
    preguntaUtilidad: PREGUNTA_UTILIDAD,
    extremosUtilidad: EXTREMOS_UTILIDAD as readonly [string, string],
    errores: {
      [SIN_CONEXION]: "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.",
      [PROBLEMA]: "Ocurrió un problema. Intenta de nuevo.",
      [NO_ENVIO]: "No pudimos enviar tu encuesta. Intenta de nuevo.",
    } as Record<string, string>,
    registrate: "Primero regístrate",
    registrateTexto: "No encontramos tu registro en este navegador. Empieza desde el consentimiento para obtener tu código.",
    irRegistro: "Ir al registro",
    sinPerfil: "Primero completa el mini test",
    sinPerfilTexto: "La encuesta se responde al final, después de ver tu perfil.",
    irTest: "Ir al mini test",
    sinGuia: "Primero termina tu guía",
    sinGuiaTexto: "La encuesta se responde al final, cuando termines las 5 fases de la guía con Rumbo.",
    irGuia: "Ir a la guía",
    cerrada: "Tu evaluación ya no está en curso",
    cerradaTexto:
      "Esta evaluación fue cerrada y ya no acepta respuestas. Si crees que es un error, avisa a la persona que te acompaña.",
    irInicio: "Ir al inicio",
    gracias: "Gracias por participar",
    graciasAntes: "Tus respuestas quedaron guardadas con el código ",
    graciasDespues: ". Recuerda: tu resultado es una orientación para explorar, no una decisión.",
    verResultado: "Ver mi resultado",
    reporte: "Reporte descargable de tu resultado — próximamente.",
    cargando: "Cargando la encuesta…",
    reintentar: "Reintentar",
    titulo: "¿Qué te pareció el sistema?",
    instruccion: (min: number, max: number, e: readonly [string, string]) =>
      `Marca de ${min} (${e[0].toLowerCase()}) a ${max} (${e[1].toLowerCase()}).`,
    contador: (n: number, total: number) => `${n} de ${total}`,
    enviando: "Enviando…",
    enviar: "Enviar respuestas",
    faltan: (n: number) => `Falta${n === 1 ? "" : "n"} ${n} respuesta${n === 1 ? "" : "s"}`,
  },
  en: {
    sus: SUS_ITEMS_EN as readonly string[],
    extremosSus: EXTREMOS_SUS_EN as readonly [string, string],
    preguntaUtilidad: PREGUNTA_UTILIDAD_EN,
    extremosUtilidad: EXTREMOS_UTILIDAD_EN as readonly [string, string],
    errores: {
      [SIN_CONEXION]: "Can't reach the server. Check your internet connection and try again.",
      [PROBLEMA]: "Something went wrong. Please try again.",
      [NO_ENVIO]: "We couldn't submit your survey. Please try again.",
    } as Record<string, string>,
    registrate: "Register first",
    registrateTexto: "We couldn't find your registration in this browser. Start from the consent page to get your code.",
    irRegistro: "Go to registration",
    sinPerfil: "Complete the mini test first",
    sinPerfilTexto: "The survey comes at the end, after you see your profile.",
    irTest: "Go to the mini test",
    sinGuia: "Finish your guide first",
    sinGuiaTexto: "The survey comes at the end, once you finish the 5 phases of the guide with Rumbo.",
    irGuia: "Go to the guide",
    cerrada: "Your evaluation is no longer in progress",
    cerradaTexto:
      "This evaluation was closed and no longer accepts answers. If you think this is a mistake, tell the person assisting you.",
    irInicio: "Go to the home page",
    gracias: "Thank you for taking part",
    graciasAntes: "Your answers were saved with the code ",
    graciasDespues: ". Remember: your result is guidance to explore, not a decision.",
    verResultado: "View my result",
    reporte: "Downloadable report of your result — coming soon.",
    cargando: "Loading the survey…",
    reintentar: "Try again",
    titulo: "What did you think of the system?",
    instruccion: (min: number, max: number, e: readonly [string, string]) =>
      `Choose from ${min} (${e[0].toLowerCase()}) to ${max} (${e[1].toLowerCase()}).`,
    contador: (n: number, total: number) => `${n} of ${total}`,
    enviando: "Sending…",
    enviar: "Submit answers",
    faltan: (n: number) => `${n} answer${n === 1 ? "" : "s"} left`,
  },
} satisfies Textos<unknown>;

const Flecha = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** Estado de la evaluación según GET /api/encuesta. */
async function pedirEstado(id: string): Promise<Estado> {
  let res: Response;
  try {
    res = await fetch(`/api/encuesta?evaluacion=${encodeURIComponent(id)}`);
  } catch {
    return { fase: "error-carga", mensaje: SIN_CONEXION };
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { fase: "error-carga", mensaje: json.error ?? PROBLEMA };
  const e = json as EstadoEncuesta;
  if (e.estado === "completa") return { fase: "terminada", codigo: e.codigo };
  if (e.estado === "excluida") return { fase: "cerrada" };
  if (!e.perfil_inicial) return { fase: "sin-perfil" };
  if (!e.guia_terminada) return { fase: "sin-guia" };
  return { fase: "formulario" };
}

// El id de la evaluación lo deja HU04 en sessionStorage. En el servidor no existe (undefined).
const sinSuscripcion = () => () => {};
function leerEvaluacionId() {
  try {
    return sessionStorage.getItem(CLAVE_EVALUACION);
  } catch {
    return null;
  }
}

/** Escala 1–5 con los extremos rotulados (.scale/.dots del prototipo). */
function Escala({
  etiqueta,
  extremos,
  valor,
  onElegir,
  deshabilitada,
}: {
  etiqueta: string;
  extremos: readonly [string, string];
  valor: number | null;
  onElegir: (v: number) => void;
  deshabilitada: boolean;
}) {
  return (
    <div className="scale">
      <div className="dots" role="group" aria-labelledby={etiqueta}>
        {VALORES.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={valor === v}
            aria-label={v === ESCALA_MIN ? `${v}, ${extremos[0]}` : v === ESCALA_MAX ? `${v}, ${extremos[1]}` : String(v)}
            disabled={deshabilitada}
            onClick={() => onElegir(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="ends" aria-hidden="true" style={{ gap: 12 }}>
        <span style={{ maxWidth: "48%" }}>{extremos[0]}</span>
        <span style={{ maxWidth: "48%", textAlign: "right" }}>{extremos[1]}</span>
      </div>
    </div>
  );
}

function Aviso({ titulo, texto, href, accion }: { titulo: string; texto: string; href: string; accion: string }) {
  return (
    <div className="wrap narrow">
      <StepsBar actual={6} />
      <section className="card">
        <h1>{titulo}</h1>
        <p className="sub2">{texto}</p>
        <div className="actions">
          <Link href={href} className="btn btn-primary">
            {accion} <Flecha />
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function Encuesta() {
  const t = T[useIdioma()];
  const mensaje = (m: string) => t.errores[m] ?? m;
  const evaluacionId = useSyncExternalStore(sinSuscripcion, leerEvaluacionId, () => undefined);
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });
  const [borrador, setBorrador] = useState<Borrador>(borradorVacio);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    (id: string) =>
      pedirEstado(id).then((e) => {
        if (e.fase === "formulario") setBorrador(leerBorrador(id)); // retoma lo marcado antes de recargar
        if (e.fase === "terminada") borrarBorrador();
        setEstado(e);
      }),
    [],
  );

  useEffect(() => {
    if (evaluacionId) void cargar(evaluacionId);
  }, [evaluacionId, cargar]);

  function cambiar(nuevo: Borrador) {
    setBorrador(nuevo);
    setError(null);
    if (evaluacionId) guardarBorrador(evaluacionId, nuevo);
  }

  async function enviar() {
    if (!evaluacionId || enviando || faltantes(borrador) > 0) return;
    setEnviando(true);
    setError(null);
    const solicitud: SolicitudEncuesta = {
      evaluacion_id: evaluacionId,
      respuestas: borrador.sus as number[],
      utilidad: borrador.utilidad!,
    };
    let res: Response;
    try {
      res = await fetch("/api/encuesta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(solicitud),
      });
    } catch {
      setError(SIN_CONEXION);
      setEnviando(false);
      return;
    }
    const json = await res.json().catch(() => ({}));
    setEnviando(false);
    if (res.ok) {
      borrarBorrador();
      setEstado({ fase: "terminada", codigo: (json as RespuestaEncuesta).codigo });
      return;
    }
    if (res.status === 409) {
      // Ya estaba cerrada (por ejemplo, la envió en otra pestaña): se muestra cómo quedó.
      void cargar(evaluacionId);
      return;
    }
    setError(json.error ?? NO_ENVIO);
  }

  if (evaluacionId === null) {
    return (
      <Aviso
        titulo={t.registrate}
        texto={t.registrateTexto}
        href="/participar"
        accion={t.irRegistro}
      />
    );
  }
  if (estado.fase === "sin-perfil") {
    return (
      <Aviso
        titulo={t.sinPerfil}
        texto={t.sinPerfilTexto}
        href="/participar/test"
        accion={t.irTest}
      />
    );
  }
  if (estado.fase === "sin-guia") {
    return (
      <Aviso
        titulo={t.sinGuia}
        texto={t.sinGuiaTexto}
        href="/participar/guia"
        accion={t.irGuia}
      />
    );
  }
  if (estado.fase === "cerrada") {
    return (
      <Aviso
        titulo={t.cerrada}
        texto={t.cerradaTexto}
        href="/"
        accion={t.irInicio}
      />
    );
  }

  if (estado.fase === "terminada") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={6} />
        <section className="card" style={{ alignItems: "center", textAlign: "center", paddingBlock: 52 }} aria-live="polite">
          <span className="done-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
          <h1>{t.gracias}</h1>
          <p className="sub2" style={{ maxWidth: "52ch" }}>
            {t.graciasAntes}
            <strong className="num">{estado.codigo}</strong>
            {t.graciasDespues}
          </p>
          <div className="actions" style={{ justifyContent: "center" }}>
            <Link href="/participar/guia" className="btn btn-primary">
              {t.verResultado} <Flecha />
            </Link>
          </div>
          {/* Espacio reservado para el reporte descargable (se implementa después). */}
          <div
            className="muted small"
            style={{
              alignSelf: "stretch",
              border: "1px dashed var(--line)",
              borderRadius: "var(--r-md)",
              padding: "14px 16px",
            }}
          >
            {t.reporte}
          </div>
        </section>
      </div>
    );
  }

  if (estado.fase !== "formulario") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={6} />
        <section className="card" aria-live="polite">
          {estado.fase === "cargando" ? (
            <p className="muted">{t.cargando}</p>
          ) : (
            <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
              <div>{mensaje(estado.mensaje)}</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!evaluacionId) return;
                  setEstado({ fase: "cargando" });
                  void cargar(evaluacionId);
                }}
              >
                {t.reintentar}
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  const respondidas = borrador.sus.filter((v) => v !== null).length;
  const faltan = faltantes(borrador);

  return (
    <div className="wrap" style={{ maxWidth: 920 }}>
      <StepsBar actual={6} />
      <div className="sec-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1>{t.titulo}</h1>
          <p className="muted">{t.instruccion(ESCALA_MIN, ESCALA_MAX, t.extremosSus)}</p>
        </div>
        <span className="chip chip-mute num" aria-live="polite">
          {t.contador(respondidas, TOTAL_SUS)}
        </span>
      </div>

      <section className="card" style={{ paddingBlock: 8, gap: 0 }} aria-busy={enviando}>
        <ol className="sus-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {t.sus.map((texto, i) => (
            <li key={i} className="sus-row">
              <span className="q" id={`sus-${i + 1}`}>
                <strong className="muted" style={{ marginRight: 6 }}>
                  {i + 1}.
                </strong>
                {texto}
              </span>
              <Escala
                etiqueta={`sus-${i + 1}`}
                extremos={t.extremosSus}
                valor={borrador.sus[i]}
                deshabilitada={enviando}
                onElegir={(v) => cambiar({ ...borrador, sus: borrador.sus.map((x, j) => (j === i ? v : x)) })}
              />
            </li>
          ))}
        </ol>
      </section>

      <section className="card" style={{ paddingBlock: 8 }}>
        <div className="sus-row">
          <span className="q" id="utilidad">
            <strong>{t.preguntaUtilidad}</strong>
          </span>
          <Escala
            etiqueta="utilidad"
            extremos={t.extremosUtilidad}
            valor={borrador.utilidad}
            deshabilitada={enviando}
            onElegir={(v) => cambiar({ ...borrador, utilidad: v })}
          />
        </div>
      </section>

      {error && (
        <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
          <div>{mensaje(error)}</div>
        </div>
      )}

      <div className="actions end">
        <button type="button" className="btn btn-primary" disabled={faltan > 0 || enviando} onClick={() => void enviar()}>
          {enviando ? t.enviando : faltan === 0 ? t.enviar : t.faltan(faltan)}
        </button>
      </div>
    </div>
  );
}
