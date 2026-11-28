"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useIdioma } from "@/components/Idioma";
import StepsBar from "@/components/StepsBar";
import type { Textos } from "@/lib/idioma";
import { CLAVE_EVALUACION } from "@/lib/registro";
import { ESCALA, ESCALA_EN, ITEMS_EN, TOTAL_ITEMS, type EstadoTest, type ItemTest } from "@/lib/test";

type Fase = "cargando" | "error-carga" | "preguntas" | "completando" | "completado" | "sesion-terminada";
/** Qué falló al guardar, para reintentar lo mismo. */
type Fallo = { mensaje: string } & ({ tipo: "responder"; valor: number } | { tipo: "completar" });

const Flecha = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

// Textos del test en español e inglés (botón ES / EN). En inglés, los ítems y la escala son los
// originales del O*NET Mini-IP (ITEMS_EN, ESCALA_EN); las respuestas se guardan por número de ítem.
const T = {
  es: {
    sinConexion: "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.",
    problema: "Ocurrió un problema. Intenta de nuevo.",
    pie: "Ítems: O*NET Interest Profiler (Mini-IP), U.S. Department of Labor, CC BY 4.0.",
    registrate: "Primero regístrate",
    registrateTexto: "No encontramos tu registro en este navegador. Empieza desde el consentimiento para obtener tu código.",
    irRegistro: "Ir al registro",
    terminaste: "Ya terminaste",
    terminasteTexto:
      "Completaste el test y la encuesta, así que tus respuestas ya no se pueden cambiar. Puedes volver a ver tu resultado.",
    verResultado: "Ver mi resultado",
    cargando: "Cargando el test…",
    reintentar: "Reintentar",
    completo: "Test completo",
    actividad: (n: number, total: number) => `Actividad ${n} de ${total}`,
    sinBuenas: "No hay respuestas buenas ni malas",
    avance: "Avance del test",
    completado: "Test completado",
    completadoTexto:
      "Con tus respuestas armamos tu perfil de intereses. Ahora tu guía te ayudará a explorar carreras a partir de él.",
    irGuia: "Ir a tu guía",
    pregunta: "¿Cuánto te gustaría…",
    item: (texto: string) => `${texto}?`,
    calculando: "Calculando tu perfil…",
    noTermino: "No pudimos terminar el test. ",
    noGuardo: "Tu respuesta no se guardó. ",
    anterior: "Anterior",
    atajo: "Atajo: teclas 1 a 5",
    escala: ESCALA as readonly string[],
  },
  en: {
    sinConexion: "Can't reach the server. Check your internet connection and try again.",
    problema: "Something went wrong. Please try again.",
    pie: "Items: O*NET Interest Profiler (Mini-IP), U.S. Department of Labor, CC BY 4.0.",
    registrate: "Register first",
    registrateTexto: "We couldn't find your registration in this browser. Start from the consent page to get your code.",
    irRegistro: "Go to registration",
    terminaste: "You're done",
    terminasteTexto:
      "You completed the test and the survey, so your answers can no longer be changed. You can view your result again.",
    verResultado: "View my result",
    cargando: "Loading the test…",
    reintentar: "Try again",
    completo: "Test complete",
    actividad: (n: number, total: number) => `Activity ${n} of ${total}`,
    sinBuenas: "There are no right or wrong answers",
    avance: "Test progress",
    completado: "Test completed",
    completadoTexto:
      "We built your interest profile from your answers. Your guide (in Spanish) will now help you explore careers based on it.",
    irGuia: "Go to your guide",
    pregunta: "How much would you like to…",
    item: (texto: string) => `${texto.charAt(0).toLowerCase()}${texto.slice(1)}?`,
    calculando: "Calculating your profile…",
    noTermino: "We couldn't finish the test. ",
    noGuardo: "Your answer was not saved. ",
    anterior: "Previous",
    atajo: "Shortcut: keys 1 to 5",
    escala: ESCALA_EN as readonly string[],
  },
} satisfies Textos<unknown>;

// Errores propios (sin mensaje del servidor): se traducen al mostrarlos, con mensajeError().
const SIN_CONEXION = "__sin_conexion";
const PROBLEMA = "__problema";

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(SIN_CONEXION);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? PROBLEMA);
  return json as T;
}

const mensajeError = (m: string, t: { sinConexion: string; problema: string }) =>
  m === SIN_CONEXION ? t.sinConexion : m === PROBLEMA ? t.problema : m;

// El id de la evaluación lo deja HU04 en sessionStorage. En el servidor no existe (undefined).
const sinSuscripcion = () => () => {};
function leerEvaluacionId() {
  try {
    return sessionStorage.getItem(CLAVE_EVALUACION);
  } catch {
    return null;
  }
}

export default function MiniTest() {
  const idioma = useIdioma();
  const t = T[idioma];
  const evaluacionId = useSyncExternalStore(sinSuscripcion, leerEvaluacionId, () => undefined);
  const [fase, setFase] = useState<Fase>("cargando");
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [items, setItems] = useState<ItemTest[]>([]);
  const [respuestas, setRespuestas] = useState<Record<number, number>>({});
  const [indice, setIndice] = useState(0);
  const [guardando, setGuardando] = useState<number | null>(null); // valor que se está enviando
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const primerBoton = useRef<HTMLButtonElement>(null);

  const completar = useCallback(async (id: string) => {
    setFase("completando");
    setFallo(null);
    try {
      await pedir("/api/test/completar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evaluacion_id: id }),
      });
      setFase("completado");
    } catch (e) {
      setFallo({ tipo: "completar", mensaje: (e as Error).message });
    }
  }, []);

  /** Pide ítems y respuestas guardadas; el estado se actualiza en el callback, al llegar los datos. */
  const cargar = useCallback(
    (id: string) =>
      Promise.all([
        pedir<{ items: ItemTest[] }>("/api/test/items"),
        pedir<EstadoTest>(`/api/test/respuestas?evaluacion=${encodeURIComponent(id)}`),
      ]).then(
        ([{ items }, estado]) => {
          const guardadas = Object.fromEntries(estado.respuestas.map((r) => [r.item_numero, r.valor]));
          setItems(items);
          setRespuestas(guardadas);
          // Sesión cerrada con la encuesta (HU12): ya no acepta cambios.
          if (estado.estado === "completa") {
            setFase("sesion-terminada");
            return;
          }
          if (estado.perfil) {
            setFase("completado");
            return;
          }
          // Retoma en el primer ítem sin responder.
          const pendiente = items.findIndex((i) => guardadas[i.numero] === undefined);
          if (pendiente === -1) {
            setIndice(items.length - 1);
            void completar(id);
          } else {
            setIndice(pendiente);
            setFase("preguntas");
          }
        },
        (e: Error) => {
          setErrorCarga(e.message);
          setFase("error-carga");
        },
      ),
    [completar],
  );

  useEffect(() => {
    if (evaluacionId) void cargar(evaluacionId);
  }, [evaluacionId, cargar]);

  const responder = useCallback(
    async (valor: number) => {
      if (fase !== "preguntas" || guardando !== null || !evaluacionId) return;
      const item = items[indice];
      setGuardando(valor);
      setFallo(null);
      try {
        await pedir("/api/test/respuestas", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ evaluacion_id: evaluacionId, item_numero: item.numero, valor }),
        });
      } catch (e) {
        // No avanza: la respuesta queda sin guardar hasta que reintente.
        setGuardando(null);
        setFallo({ tipo: "responder", valor, mensaje: (e as Error).message });
        return;
      }
      const nuevas = { ...respuestas, [item.numero]: valor };
      setRespuestas(nuevas);
      setGuardando(null);
      if (indice < items.length - 1) {
        setIndice(indice + 1);
        primerBoton.current?.focus({ preventScroll: true });
        return;
      }
      const pendiente = items.findIndex((i) => nuevas[i.numero] === undefined);
      if (pendiente === -1) void completar(evaluacionId);
      else setIndice(pendiente);
    },
    [fase, guardando, evaluacionId, items, indice, respuestas, completar],
  );

  function reintentar() {
    if (!fallo || !evaluacionId) return;
    if (fallo.tipo === "responder") void responder(fallo.valor);
    else void completar(evaluacionId);
  }

  // Atajo: teclas 1 a 5.
  useEffect(() => {
    if (fase !== "preguntas") return;
    const alPresionar = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName))) return;
      if (/^[1-5]$/.test(e.key)) {
        e.preventDefault();
        void responder(Number(e.key));
      }
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [fase, responder]);

  const pie = <p className="demo">{t.pie}</p>;

  if (evaluacionId === null) {
    return (
      <div className="wrap narrow">
        <StepsBar actual={4} />
        <section className="card">
          <h1>{t.registrate}</h1>
          <p className="sub2">{t.registrateTexto}</p>
          <div className="actions">
            <Link href="/participar" className="btn btn-primary">
              {t.irRegistro} <Flecha />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (fase === "sesion-terminada") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={6} />
        <section className="card">
          <h1>{t.terminaste}</h1>
          <p className="sub2">{t.terminasteTexto}</p>
          <div className="actions">
            <Link href="/participar/guia" className="btn btn-primary">
              {t.verResultado} <Flecha />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (fase === "cargando" || fase === "error-carga") {
    return (
      <div className="wrap narrow">
        <StepsBar actual={4} />
        <section className="card" aria-live="polite">
          {fase === "cargando" ? (
            <p className="muted">{t.cargando}</p>
          ) : (
            <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
              <div>{errorCarga && mensajeError(errorCarga, t)}</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!evaluacionId) return;
                  setFase("cargando");
                  setErrorCarga(null);
                  void cargar(evaluacionId);
                }}
              >
                {t.reintentar}
              </button>
            </div>
          )}
        </section>
        {pie}
      </div>
    );
  }

  const terminado = fase === "completado";
  const respondidas = Object.keys(respuestas).length;
  const avance = terminado ? TOTAL_ITEMS : Math.min(respondidas, TOTAL_ITEMS);
  const item = items[indice];
  const elegido = guardando ?? respuestas[item.numero];

  return (
    <div className="wrap narrow">
      <StepsBar actual={4} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong className="num">
            {terminado ? t.completo : t.actividad(indice + 1, items.length)}
          </strong>
          <span className="muted small">{t.sinBuenas}</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label={t.avance}
          aria-valuemin={0}
          aria-valuemax={TOTAL_ITEMS}
          aria-valuenow={avance}
        >
          <i style={{ width: `${Math.round((avance / TOTAL_ITEMS) * 100)}%` }} />
        </div>
      </div>

      {terminado ? (
        <section className="card" style={{ alignItems: "center", textAlign: "center", paddingBlock: 48 }}>
          <span className="done-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
          <h1>{t.completado}</h1>
          <p className="sub2" style={{ maxWidth: "48ch" }}>
            {t.completadoTexto}
          </p>
          <Link href="/participar/guia" className="btn btn-primary">
            {t.irGuia} <Flecha />
          </Link>
        </section>
      ) : (
        <section className="card" aria-busy={fase === "completando" || guardando !== null}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="muted">{t.pregunta}</span>
            <h1 className="item-q" id="item-q" aria-live="polite">
              {t.item(idioma === "en" ? (ITEMS_EN[item.numero] ?? item.texto) : item.texto)}
            </h1>
          </div>
          <div className="likert" role="group" aria-labelledby="item-q">
            {t.escala.map((etiqueta, k) => (
              <button
                key={etiqueta}
                ref={k === 0 ? primerBoton : undefined}
                type="button"
                aria-pressed={elegido === k + 1}
                disabled={fase === "completando"}
                onClick={() => void responder(k + 1)}
              >
                <b>{k + 1}</b>
                <span>{etiqueta}</span>
              </button>
            ))}
          </div>
          {fase === "completando" && !fallo && (
            <p className="muted" aria-live="polite">
              {t.calculando}
            </p>
          )}
          {fallo && (
            <div className="callout" role="alert" style={{ background: "var(--bad-bg)", color: "var(--bad)" }}>
              <div>
                {fallo.tipo === "completar" ? t.noTermino : t.noGuardo}
                {mensajeError(fallo.mensaje, t)}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={reintentar}>
                {t.reintentar}
              </button>
            </div>
          )}
          <div className="actions" style={{ justifyContent: "space-between" }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={indice === 0 || guardando !== null || fase === "completando"}
              onClick={() => {
                setFallo(null);
                setIndice(indice - 1);
              }}
            >
              {t.anterior}
            </button>
            <span className="demo solo-teclado">{t.atajo}</span>
          </div>
        </section>
      )}
      {pie}
    </div>
  );
}
