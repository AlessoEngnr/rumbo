"use client";

// Fase 2 · Conoce la realidad (sección 4 de docs/guia-ia.md): focos con progreso, datos
// clave con su fuente, dónde estudiarla, ficha, tarjetas en carrusel con reacciones y
// «Tu porqué», y «Lo que dijiste al ver esta carrera». La fase 3 reutiliza PestanaFoco y Foco.
import { memo, useRef, useState } from "react";
import type { DatoClave, FocoVista, LienzoFase2, TarjetaVista } from "@/lib/guia-estado";
import { ETIQUETA_REACCION } from "@/lib/guia-textos";
import { MAX_RESUMEN_NOTA, VALORES_REACCION } from "@/lib/guia-tipos";
import { useEstado, useGuia, useOcupado, useOptimista, useOptimistaDe } from "./contexto";
import Nota from "./Nota";
import Pendientes from "./Pendientes";
import { Viaje } from "./Viaje";

function Fase2() {
  const { ejecutar, avanzarFase3 } = useGuia();
  const l = useEstado((e) => e.lienzo.fase2);
  const focos = useEstado((e) => e.focos);
  const focoServidor = useEstado((e) => e.foco_actual);
  const ocupadoAtras = useOcupado("ir_fase:1");
  const ocupadoSiguiente = useOcupado("ir_fase:3");
  // La pestaña se marca al instante; el contenido del foco llega con la respuesta.
  const focoActual = useOptimistaDe<string>("foco:") ?? focoServidor;

  return (
    <section className="gu-fase" aria-labelledby="h-fase2">
      <div className="gu-fase-cab">
        <h2 id="h-fase2">2 · Conoce la realidad</h2>
        <p>Cómo es estudiar y trabajar en cada una de tus carreras, con datos verificados.</p>
      </div>

      {l ? (
        <>
          <div className="gu-focos" role="tablist" aria-label="Carrera en foco">
            {focos.map((f) => (
              <PestanaFoco key={f.carrera_id} f={f} sel={f.carrera_id === focoActual} />
            ))}
          </div>
          <div id="panel-foco" role="tabpanel" aria-label={l.foco.nombre} className="gu-fase">
            <Foco key={l.foco.id} l={l} />
          </div>
        </>
      ) : (
        <div className="gu-vacio">
          No hay carreras que revisar: no tienes carreras en mente y tu familia más afín no tiene carreras en tus lugares. Puedes volver a la
          fase 1 y añadir alguna.
        </div>
      )}

      <div className="gu-acciones-fase">
        <button
          type="button"
          className="gu-btn"
          aria-busy={ocupadoAtras || undefined}
          onClick={() => void ejecutar({ tipo: "ir_fase", fase: 1 }, "ir_fase:1")}
        >
          Atrás
        </button>
        <button type="button" className="gu-btn prim" aria-busy={ocupadoSiguiente || undefined} onClick={avanzarFase3}>
          Siguiente: Abre y elige
        </button>
      </div>
    </section>
  );
}

export default memo(Fase2);

export const PestanaFoco = memo(function PestanaFoco({ f, sel }: { f: FocoVista; sel: boolean }) {
  const { ejecutar } = useGuia();
  const clave = `foco:${f.carrera_id}`;
  const ocupado = useOcupado(clave);
  return (
    <button
      type="button"
      role="tab"
      className="gu-foco"
      aria-selected={sel}
      aria-controls="panel-foco"
      aria-busy={ocupado || undefined}
      onClick={() => !sel && void ejecutar({ tipo: "cambiar_foco", carrera_id: f.carrera_id }, clave, f.carrera_id)}
    >
      {f.nombre}
      {f.de_test && " (de tu test)"}
      <span className={`gu-prog${f.completo ? " ok" : ""}`}>
        {f.progreso.hechos}/{f.progreso.total}
        <span className="sr"> hecho</span>
      </span>
    </button>
  );
});

function Dato({ k, d }: { k: string; d: DatoClave | null }) {
  return (
    <div className="gu-dato">
      <span className="k">{k}</span>
      {d ? (
        <>
          <span className="v">{d.texto}</span>
          {d.url ? (
            <a className="gu-fuente" href={d.url} target="_blank" rel="noopener noreferrer" aria-label={`Fuente: ${d.fuente} (abre en otra pestaña)`}>
              {d.fuente}
            </a>
          ) : (
            <span className="gu-fuente">
              <span className="sr">Fuente: </span>
              {d.fuente}
            </span>
          )}
        </>
      ) : (
        <span className="v sin">Sin dato verificado</span>
      )}
    </div>
  );
}

export const Foco = memo(function Foco({ l }: { l: LienzoFase2 }) {
  const notaOsm = useEstado((e) => e.nota_osm);
  return (
    <>
      <Pendientes lista={l.pendientes} etiqueta={`Pendientes de ${l.foco.nombre}`} />

      <div className="gu-datos">
        <Dato k="Duración" d={l.datos.duracion} />
        <Dato k="Después de egresar" d={l.datos.despues_de_egresar} />
        <Dato k="Ingreso de egresados" d={l.datos.ingreso_egresados} />
      </div>

      <div className="gu-card">
        <h3>Dónde estudiarla</h3>
        <div className="gu-donde">
          {l.donde.length ? (
            l.donde.map((d) => (
              <div key={d.departamento} className="gu-donde-fila">
                <b>{d.nombre}</b>
                <span>
                  {d.universidades} {d.universidades === 1 ? "universidad" : "universidades"}
                </span>
                <span className="gu-donde-viaje">
                  {d.trayecto ? (
                    <>
                      <Viaje t={d.trayecto} compacto />
                      <span className="gu-frec">{d.trayecto.frecuencia}</span>
                    </>
                  ) : (
                    <span className="gu-sub">Sin estimado de viaje</span>
                  )}
                </span>
              </div>
            ))
          ) : (
            <span className="gu-vacio-txt">No se ofrece en tus lugares. Puedes añadir otro departamento en la fase 1.</span>
          )}
        </div>
        <span className="gu-fuente">SUNEDU · catálogo de universidades licenciadas</span>
        {l.donde.some((d) => d.trayecto && !d.trayecto.misma_ciudad) && <p className="gu-nota-p">{notaOsm}.</p>}
      </div>

      <div className="gu-card">
        <div className="gu-info-2">
          <div>
            <h4>Qué se hace</h4>
            <p>{l.ficha.que_se_hace?.trim() || <span className="gu-vacio-txt">Sin dato verificado</span>}</p>
          </div>
          <div>
            <h4>Cursos típicos</h4>
            <p>{l.ficha.cursos_tipicos?.trim() || <span className="gu-vacio-txt">Sin dato verificado</span>}</p>
          </div>
        </div>
      </div>

      {l.tarjetas.length ? <Carrusel tarjetas={l.tarjetas} carreraId={l.foco.id} /> : <div className="gu-vacio">{l.aviso_tarjetas}</div>}

      <div className="gu-card">
        <h3>Lo que dijiste al ver esta carrera</h3>
        {l.eje?.nota ? (
          <Nota nota={l.eje.nota} ctx="lienzo" objeto={l.eje.nombre} />
        ) : (
          <span className="gu-vacio-txt">Rumbo te hará una pregunta sobre cómo quieres vivir.</span>
        )}
      </div>
    </>
  );
});

// ---------------------------------------------------------------------
// Carrusel de tarjetas: una a la vez, con flechas, puntos e «n de m». No avanza solo:
// pasa a la siguiente cuando se registra el porqué de una obligatoria o, en las
// opcionales, al reaccionar.
// ---------------------------------------------------------------------
function indiceInicial(tarjetas: TarjetaVista[], objetivo: { tipo: string; tarjeta_id?: string }) {
  if (objetivo.tarjeta_id) {
    const i = tarjetas.findIndex((t) => t.id === objetivo.tarjeta_id);
    if (i >= 0) return i;
  }
  return 0;
}

function Carrusel({ tarjetas, carreraId }: { tarjetas: TarjetaVista[]; carreraId: string }) {
  const objetivo = useEstado((e) => e.siguiente.objetivo);
  const [i, setI] = useState(() => indiceInicial(tarjetas, objetivo as { tipo: string; tarjeta_id?: string }));
  const [previas, setPrevias] = useState(tarjetas);
  const toque = useRef<number | null>(null);
  const m = tarjetas.length;
  const idx = Math.min(i, m - 1);

  // Al llegar un estado nuevo, se compara la tarjeta en pantalla con su versión anterior.
  if (previas !== tarjetas) {
    setPrevias(tarjetas);
    const actual = tarjetas[idx];
    const antes = previas.find((t) => t.id === actual?.id);
    if (actual && antes && idx < m - 1) {
      const porqueNuevo = actual.obligatoria && !antes.porque && !!actual.porque;
      const reaccionNueva = !actual.obligatoria && !!actual.reaccion && actual.reaccion.valor !== antes.reaccion?.valor;
      if (porqueNuevo || reaccionNueva) setI(idx + 1);
    }
  }

  // Moverse no depende del servidor: es estado local, inmediato.
  const ir = (n: number) => setI(Math.max(0, Math.min(m - 1, n)));

  return (
    <section
      className="gu-carrusel"
      aria-roledescription="carrusel"
      aria-label="Tarjetas de realidad"
      onKeyDown={(ev) => {
        if ((ev.target as HTMLElement).closest("textarea, select, input")) return;
        if (ev.key === "ArrowLeft") ir(idx - 1);
        if (ev.key === "ArrowRight") ir(idx + 1);
      }}
      onTouchStart={(ev) => {
        toque.current = ev.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(ev) => {
        const x0 = toque.current;
        toque.current = null;
        const x1 = ev.changedTouches[0]?.clientX;
        if (x0 == null || x1 == null || Math.abs(x1 - x0) < 50) return;
        ir(x1 < x0 ? idx + 1 : idx - 1);
      }}
    >
      <div className="gu-carrusel-cab">
        <h3>Lo duro y lo que engancha</h3>
        <span className="gu-cuenta" aria-live="polite">
          {idx + 1} de {m}
        </span>
      </div>
      {/* Todas en la misma celda: el carrusel mide lo de la tarjeta más alta y no salta al moverse. */}
      <div className="gu-carrusel-pista">
        {tarjetas.map((t, n) => (
          <Tarjeta key={t.id} t={t} carreraId={carreraId} pos={n + 1} total={m} visible={n === idx} />
        ))}
      </div>
      {m > 1 && (
        <div className="gu-carrusel-nav">
          <button type="button" className="gu-flecha" onClick={() => ir(idx - 1)} disabled={idx === 0} aria-label="Tarjeta anterior">
            ‹
          </button>
          <div className="gu-puntos">
            {tarjetas.map((x, n) => (
              <button
                key={x.id}
                type="button"
                className={`gu-punto${n === idx ? " on" : ""}${x.reaccion ? " hecho" : ""}`}
                aria-label={`Ir a la tarjeta ${n + 1}: ${x.titulo}`}
                aria-current={n === idx ? "true" : undefined}
                onClick={() => ir(n)}
              />
            ))}
          </div>
          <button type="button" className="gu-flecha" onClick={() => ir(idx + 1)} disabled={idx === m - 1} aria-label="Tarjeta siguiente">
            ›
          </button>
        </div>
      )}
    </section>
  );
}

const Tarjeta = memo(function Tarjeta({ t, carreraId, pos, total, visible }: { t: TarjetaVista; carreraId: string; pos: number; total: number; visible: boolean }) {
  const { ejecutar } = useGuia();
  const o = useEstado((e) => e.siguiente.objetivo);
  const ahora = (o.tipo === "reaccion" || o.tipo === "porque") && o.tarjeta_id === t.id;
  const pideEsta = o.tipo === "porque" && o.tarjeta_id === t.id;
  const clave = `reac:${t.id}`;
  const ocupado = useOcupado(clave);
  // La reacción elegida se marca al instante; si el servidor no la acepta, vuelve a la anterior.
  const elegida = useOptimista<string>(clave) ?? t.reaccion?.valor;
  return (
    <article
      className={`gu-realidad ${t.tipo}${ahora ? " ahora" : ""}${visible ? "" : " oculta"}`}
      aria-roledescription="tarjeta"
      aria-label={`${pos} de ${total}: ${t.titulo}`}
      aria-hidden={!visible || undefined}
      inert={!visible}
    >
      <div className="gu-realidad-cab">
        <span className="gu-tipo">{t.tipo === "duro" ? "LO DURO" : "LO QUE ENGANCHA"}</span>
        {!t.obligatoria && <span className="gu-opcional">opcional</span>}
      </div>
      <h3>{t.titulo}</h3>
      <p>{t.texto}</p>
      {(t.fuentes.length > 0 || t.de_familia) && (
        <div className="gu-fuentes">
          {t.fuentes.map((f) => (
            <span key={f} className="gu-fuente">
              <span className="sr">Fuente: </span>
              {f}
            </span>
          ))}
          {t.de_familia && <span className="gu-nota-p">Tarjeta de su familia de carreras</span>}
        </div>
      )}
      <div className="gu-reacciones" role="group" aria-label="Tu reacción">
        {VALORES_REACCION.map((v) => (
          <button
            key={v}
            type="button"
            className={`gu-btn mini${elegida === v ? " sel" : ""}`}
            aria-pressed={elegida === v}
            aria-busy={ocupado || undefined}
            onClick={() => void ejecutar({ tipo: "reaccion", tarjeta_id: t.id, valor: v, carrera_id: carreraId }, clave, v)}
          >
            {ETIQUETA_REACCION[v]}
          </button>
        ))}
      </div>
      {t.reaccion && (
        <div className="gu-porque-box">
          <h4>Tu porqué{!t.obligatoria && <span className="gu-opcional"> opcional</span>}</h4>
          {t.porque ? (
            <Nota nota={t.reaccion} ctx="lienzo" />
          ) : (
            <PorqueDirecto notaId={t.reaccion.id} titulo={t.titulo} pideEsta={pideEsta} />
          )}
        </div>
      )}
    </article>
  );
});

/**
 * Escribir el porqué en la misma tarjeta (sin pasar por el chat). Se guarda como una versión
 * de la nota de la reacción con el texto del alumno (editar_nota, origen «Lo corregiste»).
 */
function PorqueDirecto({ notaId, titulo, pideEsta }: { notaId: string; titulo: string; pideEsta: boolean }) {
  const { ejecutar } = useGuia();
  const [texto, setTexto] = useState("");
  const clave = `nota:${notaId}`;
  const ocupado = useOcupado(clave);
  const id = `porque-${notaId}`;
  const limpio = texto.trim().replace(/\s+/g, " ");
  return (
    <form
      className="gu-editor"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!limpio || ocupado) return;
        if (await ejecutar({ tipo: "editar_nota", nota_id: notaId, resumen: limpio }, clave)) setTexto("");
      }}
    >
      <label className="gu-sub" htmlFor={id}>
        {pideEsta ? "Escríbelo aquí o respóndele a Rumbo en el chat." : `¿Por qué reaccionaste así a «${titulo}»?`}
      </label>
      <textarea id={id} value={texto} maxLength={MAX_RESUMEN_NOTA} placeholder="Por ejemplo: no me veo haciendo eso todos los días" onChange={(ev) => setTexto(ev.target.value)} />
      <div className="gu-editor-pie">
        <span className="gu-cuenta" aria-hidden="true">
          {texto.length}/{MAX_RESUMEN_NOTA}
        </span>
        <button type="submit" className="gu-btn mini prim" disabled={!limpio} aria-busy={ocupado || undefined}>
          {ocupado ? "Guardando…" : "Guardar mi porqué"}
        </button>
      </div>
    </form>
  );
}
