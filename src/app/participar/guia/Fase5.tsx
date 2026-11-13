"use client";

// Fase 5 · Tu plan (docs/guia-ia.md §4d): dónde postular a su primera opción y a su plan B (las
// universidades de sus lugares, con sus datos verificados), los próximos pasos que arma Rumbo y
// su primer paso. Al final, el cierre y el paso a la encuesta.
import { memo, useState } from "react";
import type { LienzoFase5, OfertaPlanVista, OpcionPlan } from "@/lib/guia-estado";
import { MAX_RESUMEN_NOTA } from "@/lib/guia-tipos";
import { useEstado, useGuia, useOcupado, useOptimista } from "./contexto";
import Pendientes from "./Pendientes";
import { Viaje } from "./Viaje";

function Fase5() {
  const { ejecutar, terminar } = useGuia();
  const l = useEstado((e) => e.lienzo.fase5);
  const cierre = useEstado((e) => e.cierre);
  const ocupadoAtras = useOcupado("ir_fase:4");
  const ocupadoTerminar = useOcupado("terminar");
  if (!l) return null;

  return (
    <section className="gu-fase" aria-labelledby="h-fase5">
      <div className="gu-fase-cab">
        <h2 id="h-fase5">5 · Tu plan</h2>
        <p>Dónde postular y qué hacer primero. Lo que no está verificado, confírmalo en la web o en la oficina de admisión de cada universidad.</p>
      </div>

      <Pendientes lista={l.pendientes} etiqueta="Pendientes de tu plan" />
      {l.opciones.length ? (
        l.opciones.map((o) => <Opcion key={o.rol} o={o} />)
      ) : (
        <div className="gu-vacio">Aún no tienes una primera opción. Vuelve a la balanza y elígela.</div>
      )}
      <Pasos l={l} />
      <PrimerPaso actual={l.primer_paso} />

      {cierre && (
        <div className="gu-cierre" aria-labelledby="h-cierre">
          <h3 id="h-cierre">Tu resumen</h3>
          <p>{cierre.texto}</p>
          <p className="gu-nota-p">Al terminar la guía pasas a una encuesta corta sobre cómo te fue. Tus respuestas quedan guardadas.</p>
        </div>
      )}

      <div className="gu-acciones-fase">
        <button type="button" className="gu-btn" aria-busy={ocupadoAtras || undefined} onClick={() => void ejecutar({ tipo: "ir_fase", fase: 4 }, "ir_fase:4")}>
          Atrás
        </button>
        <button type="button" className="gu-btn prim" aria-busy={ocupadoTerminar || undefined} onClick={terminar}>
          Terminar la guía
        </button>
      </div>
    </section>
  );
}

export default memo(Fase5);

const Opcion = memo(function Opcion({ o }: { o: OpcionPlan }) {
  const titulo = `opcion-${o.rol}`;
  return (
    <div className="gu-card" aria-labelledby={titulo}>
      <div className="gu-balanza-cab">
        <h3 id={titulo}>Dónde postular a {o.carrera.nombre}</h3>
        <span className={`gu-pill ${o.rol === "primera" ? "sube" : "cero"}`}>{o.rol === "primera" ? "1.ª opción" : "Plan B"}</span>
      </div>
      {o.ofertas.length ? (
        <ul className="gu-balanza-lista">
          {o.ofertas.map((x) => (
            <Universidad key={x.oferta_id} x={x} rol={o.rol} elegida={o.elegida} />
          ))}
        </ul>
      ) : (
        <span className="gu-vacio-txt">No se ofrece en tus lugares. Puedes añadir otro departamento en la fase 1.</span>
      )}
      <span className="gu-fuente">SUNEDU · universidades licenciadas · datos verificados por el equipo</span>
    </div>
  );
});

function Fila({ k, v, sin = "Sin dato verificado" }: { k: string; v: string | null; sin?: string }) {
  return (
    <span className="gu-plan-fila">
      <span className="k">{k}</span> {v ?? <span className="gu-vacio-txt">{sin}</span>}
    </span>
  );
}

function Universidad({ x, rol, elegida }: { x: OfertaPlanVista; rol: OpcionPlan["rol"]; elegida: string | null }) {
  const { ejecutar } = useGuia();
  const clave = `universidad:${rol}`;
  const ocupado = useOcupado(clave);
  const sel = (useOptimista<string>(clave) ?? elegida) === x.oferta_id;
  return (
    <li className={`gu-balanza-item gu-universidad${sel ? " sel" : ""}`}>
      <div className="gu-universidad-cuerpo">
        <b>
          {x.universidad}
          {x.siglas ? ` (${x.siglas})` : ""}
        </b>
        <span className="gu-sub">
          {x.gestion === "publica" ? "Pública" : "Privada"} · {x.departamento_nombre}
          {x.modalidad ? ` · ${x.modalidad}` : ""}
        </span>
        {x.trayecto && <Viaje t={x.trayecto} compacto />}
        <Fila k="Duración:" v={x.duracion} />
        <Fila k="Pensión:" v={x.pension} sin={x.gestion === "publica" ? "Pública: la enseñanza es gratuita por ley" : "Sin dato verificado"} />
        <Fila k="Admisión:" v={x.admision} />
        {x.enlace && (
          <a className="gu-fuente" href={x.enlace} target="_blank" rel="noopener noreferrer">
            Ver en su web (abre en otra pestaña)
          </a>
        )}
      </div>
      <button
        type="button"
        className={`gu-btn mini${sel ? " sel" : ""}`}
        aria-pressed={sel}
        aria-busy={ocupado || undefined}
        onClick={() => !sel && void ejecutar({ tipo: "universidad", rol, oferta_id: x.oferta_id }, clave, x.oferta_id)}
      >
        {sel ? "Postularía aquí" : "Elegir"}
      </button>
    </li>
  );
}

const Pasos = memo(function Pasos({ l }: { l: LienzoFase5 }) {
  return (
    <div className="gu-card" aria-labelledby="h-pasos">
      <h3 id="h-pasos">Tus próximos pasos</h3>
      <ol className="gu-pasos">
        {l.pasos.map((p) => (
          <li key={p.id}>
            {p.texto}
            {p.url && (
              <>
                {" "}
                <a href={p.url} target="_blank" rel="noopener noreferrer">
                  Ir a la web
                </a>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
});

function PrimerPaso({ actual }: { actual: string | null }) {
  const { ejecutar } = useGuia();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const clave = "primer_paso";
  const ocupado = useOcupado(clave);
  const limpio = texto.trim().replace(/\s+/g, " ");
  const abierto = editando || !actual;
  return (
    <div className="gu-card" aria-labelledby="h-primer-paso">
      <h3 id="h-primer-paso">Tu primer paso</h3>
      {!abierto ? (
        <div className="gu-nota">
          <div className="gu-nota-res">{actual}</div>
          <div>
            <button
              type="button"
              className="gu-lapiz"
              onClick={() => {
                setTexto(actual ?? "");
                setEditando(true);
              }}
            >
              Cambiar
            </button>
          </div>
        </div>
      ) : (
        <form
          className="gu-editor"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!limpio || ocupado) return;
            if (await ejecutar({ tipo: "primer_paso", texto: limpio }, clave)) {
              setTexto("");
              setEditando(false);
            }
          }}
        >
          <label className="gu-sub" htmlFor="primer-paso">
            ¿Qué vas a hacer primero, esta semana? Escríbelo aquí o elige una sugerencia en el chat.
          </label>
          <textarea
            id="primer-paso"
            value={texto}
            maxLength={MAX_RESUMEN_NOTA}
            placeholder="Por ejemplo: revisar el cronograma de admisión de la universidad"
            onChange={(ev) => setTexto(ev.target.value)}
          />
          <div className="gu-editor-pie">
            <span className="gu-cuenta" aria-hidden="true">
              {texto.length}/{MAX_RESUMEN_NOTA}
            </span>
            {actual && (
              <button type="button" className="gu-btn mini" onClick={() => setEditando(false)}>
                Cancelar
              </button>
            )}
            <button type="submit" className="gu-btn mini prim" disabled={!limpio} aria-busy={ocupado || undefined}>
              {ocupado ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
