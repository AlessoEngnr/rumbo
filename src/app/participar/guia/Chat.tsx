"use client";

// Chat con Rumbo (sección 5): mensajes, eventos, «Ahora: …», sugerencias del pendiente
// actual y el campo de texto (acción texto: la responde la IA, sección 9).
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { MAX_TEXTO } from "@/lib/guia-acciones";
import type { MensajeVista, SugerenciaVista } from "@/lib/guia-estado";
import { useEstado, useGuia, useHayAccion, useOcupado } from "./contexto";

/** Mensajes solo en pantalla: avisos de Rumbo, errores y lo que el alumno acaba de escribir. */
export type MensajeLocal = { id: string; fase: number; texto: string; tipo: "ia" | "error" | "tu"; despuesDe: string | null };

const NOMBRE_FASE: Record<number, string> = { 1: "Punto de partida", 2: "Conoce la realidad", 3: "Abre y elige", 4: "Pon en la balanza", 5: "Tu plan" };

function Local({ m }: { m: MensajeLocal }) {
  if (m.tipo === "tu") {
    return (
      <div className="gu-msg tu">
        <span className="sr">Tú: </span>
        {m.texto}
      </div>
    );
  }
  return (
    <div className={`gu-msg ia${m.tipo === "error" ? " error" : ""}`} role={m.tipo === "error" ? "alert" : undefined}>
      <span className="sr">Rumbo: </span>
      {m.texto}
    </div>
  );
}

/** «Salud −8» / «Salud +5» → color del evento. */
function tonoEvento(texto: string) {
  if (/\s\+\d+$/.test(texto)) return "sube";
  if (/\s[−-]\d+$/.test(texto)) return "baja";
  return "info";
}

const Burbuja = memo(function Burbuja({ m }: { m: MensajeVista }) {
  if (m.rol === "sistema") return <div className={`gu-evento ${tonoEvento(m.texto)}`}>{m.texto}</div>;
  return (
    <div className={`gu-msg ${m.rol === "ia" ? "ia" : "tu"}`}>
      <span className="sr">{m.rol === "ia" ? "Rumbo: " : "Tú: "}</span>
      {m.texto}
    </div>
  );
});

/** Una respuesta sugerida. Mientras Rumbo responde, se ve igual (sin salto) pero no se puede tocar:
 * es de la pregunta que está por cambiar. */
const Sugerencia = memo(function Sugerencia({ s, para, bloqueada }: { s: SugerenciaVista; para: string; bloqueada: boolean }) {
  const { ejecutar } = useGuia();
  const clave = `sug:${s.id}`;
  const ocupado = useOcupado(clave);
  return (
    <button
      type="button"
      className="gu-sug"
      aria-busy={ocupado || undefined}
      aria-disabled={bloqueada || undefined}
      onClick={() => !bloqueada && void ejecutar({ tipo: "sugerencia", id: s.id, para }, clave)}
    >
      {s.texto}
    </button>
  );
});

function Chat({ locales }: { locales: MensajeLocal[] }) {
  const fase = useEstado((e) => e.fase);
  const todos = useEstado((e) => e.mensajes);
  const siguiente = useEstado((e) => e.siguiente);
  const terminada = useEstado((e) => e.terminada);
  const ia = useEstado((e) => e.ia);
  const { enviarTexto } = useGuia();
  const [texto, setTexto] = useState("");
  const escribiendo = useHayAccion();
  const caja = useRef<HTMLDivElement>(null);
  const mensajes = useMemo(() => todos.filter((m) => m.fase === fase), [todos, fase]);
  const mios = locales.filter((m) => m.fase === fase);
  const o = siguiente.objetivo;
  const muestraAhora = o.tipo !== "listo1" && o.tipo !== "listo2" && o.tipo !== "listo3" && o.tipo !== "listo4" && o.tipo !== "listo5" && o.tipo !== "otro_foco";
  const puedeEscribir = ia.disponible && !terminada;

  const enviar = async () => {
    const t = texto.trim();
    if (!t || !puedeEscribir) return;
    setTexto("");
    // Si no se pudo enviar, el texto vuelve al campo para no perderlo.
    if (!(await enviarTexto(t))) setTexto((actual) => actual || t);
  };

  // Siempre al último mensaje.
  const total = mensajes.length + mios.length + (escribiendo ? 1 : 0);
  useEffect(() => {
    const c = caja.current;
    if (c) c.scrollTop = c.scrollHeight;
  }, [total, fase]);

  const localesTras = (id: string | null) =>
    mios.filter((m) => m.despuesDe === id).map((m) => <Local key={m.id} m={m} />);
  const ids = new Set(mensajes.map((m) => m.id));

  return (
    <>
      <div className="gu-chat-cab">
        <div className="gu-avatar" aria-hidden="true">
          R
        </div>
        <div style={{ minWidth: 0 }}>
          <b>Rumbo</b>
          <small>
            Fase {fase} · {NOMBRE_FASE[fase]}
          </small>
          {muestraAhora && (
            <span className="gu-siguiente" title="Lo que Rumbo va a preguntar ahora">
              Ahora: {siguiente.etiqueta}
            </span>
          )}
        </div>
      </div>
      <div className="gu-mensajes" ref={caja} role="log" aria-live="polite" aria-label="Mensajes con Rumbo">
        {localesTras(null)}
        {mensajes.map((m) => (
          <div key={m.id} className="gu-msg-grupo">
            <Burbuja m={m} />
            {localesTras(m.id)}
          </div>
        ))}
        {/* Mensajes locales anclados a un mensaje de otra fase: al final. */}
        {mios
          .filter((m) => m.despuesDe !== null && !ids.has(m.despuesDe))
          .map((m) => (
            <Local key={m.id} m={m} />
          ))}
        {escribiendo && <div className="gu-escribiendo">Rumbo está escribiendo…</div>}
      </div>
      {siguiente.sugerencias.length > 0 && !terminada && (
        <div className="gu-sugerencias" role="group" aria-label="Respuestas sugeridas">
          {siguiente.sugerencias.map((s) => (
            <Sugerencia key={s.id} s={s} para={siguiente.clave} bloqueada={escribiendo} />
          ))}
        </div>
      )}
      <form
        className="gu-redactar"
        onSubmit={(ev) => {
          ev.preventDefault();
          void enviar();
        }}
      >
        <label className="sr" htmlFor="chat-texto">
          Escribe tu mensaje a Rumbo
        </label>
        <input
          id="chat-texto"
          placeholder={puedeEscribir ? "Escribe tu respuesta…" : "Responde con las sugerencias"}
          autoComplete="off"
          maxLength={MAX_TEXTO}
          disabled={!puedeEscribir}
          value={texto}
          onChange={(ev) => setTexto(ev.target.value)}
          aria-describedby="chat-limite"
        />
        <button className="gu-btn prim" type="submit" disabled={!puedeEscribir || !texto.trim()}>
          Enviar
        </button>
      </form>
      <p className="gu-limite" id="chat-limite">
        {terminada
          ? "La guía terminó."
          : ia.disponible
            ? `Hasta ${MAX_TEXTO} caracteres. Rumbo anota lo que entiende en «Lo que sé de ti»; puedes corregirlo.`
            : "Ahora no puedo leer mensajes escritos. Responde con las sugerencias y con los controles del centro."}
      </p>
    </>
  );
}

export default memo(Chat);
