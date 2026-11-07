"use client";

// Fase 2 · Conoce la realidad (sección 4 de docs/guia-ia.md): focos con progreso, datos
// clave con su fuente, dónde estudiarla, ficha, tarjetas en carrusel con reacciones y
// «Tu porqué», y «Lo que dijiste al ver esta carrera». Al final, el cierre provisional.
import { useRef, useState } from "react";
import type { DatoClave, LienzoFase2, TarjetaVista } from "@/lib/guia-estado";
import { ETIQUETA_REACCION } from "@/lib/guia-textos";
import { VALORES_REACCION } from "@/lib/guia-tipos";
import { useGuia } from "./contexto";
import Nota from "./Nota";
import Pendientes from "./Pendientes";
import { Viaje } from "./Viaje";

export default function Fase2() {
  const { estado: e, ejecutar, ocupado, terminar } = useGuia();
  const l = e.lienzo.fase2;

  return (
    <section className="gu-fase" aria-labelledby="h-fase2">
      <div className="gu-fase-cab">
        <h2 id="h-fase2">2 · Conoce la realidad</h2>
        <p>Cómo es estudiar y trabajar en cada una de tus carreras, con datos verificados.</p>
      </div>

      {l ? (
        <>
          <div className="gu-focos" role="tablist" aria-label="Carrera en foco">
            {e.focos.map((f) => {
              const sel = f.carrera_id === e.foco_actual;
              const clave = `foco:${f.carrera_id}`;
              return (
                <button
                  key={f.carrera_id}
                  type="button"
                  role="tab"
                  className="gu-foco"
                  aria-selected={sel}
                  aria-controls="panel-foco"
                  aria-busy={ocupado(clave) || undefined}
                  onClick={() => !sel && void ejecutar({ tipo: "cambiar_foco", carrera_id: f.carrera_id }, clave)}
                >
                  {f.nombre}
                  {f.de_test && " (de tu test)"}
                  <span className={`gu-prog${f.completo ? " ok" : ""}`}>
                    {f.progreso.hechos}/{f.progreso.total}
                    <span className="sr"> hecho</span>
                  </span>
                </button>
              );
            })}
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

      {e.cierre && (
        <div className="gu-cierre" aria-labelledby="h-cierre">
          <h3 id="h-cierre">Tu resumen</h3>
          <p>{e.cierre.texto}</p>
          <p className="gu-nota-p">Al terminar la guía pasas a la encuesta; tus respuestas quedan guardadas.</p>
        </div>
      )}

      <div className="gu-acciones-fase">
        <button
          type="button"
          className="gu-btn"
          aria-busy={ocupado("ir_fase:1") || undefined}
          onClick={() => void ejecutar({ tipo: "ir_fase", fase: 1 }, "ir_fase:1")}
        >
          Atrás
        </button>
        <button type="button" className="gu-btn prim" aria-busy={ocupado("terminar") || undefined} onClick={terminar}>
          Terminar la guía
        </button>
      </div>
    </section>
  );
}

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

function Foco({ l }: { l: LienzoFase2 }) {
  const { estado: e } = useGuia();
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
        {l.donde.some((d) => d.trayecto && !d.trayecto.misma_ciudad) && <p className="gu-nota-p">{e.nota_osm}.</p>}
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
}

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
  const { estado: e } = useGuia();
  const [i, setI] = useState(() => indiceInicial(tarjetas, e.siguiente.objetivo as { tipo: string; tarjeta_id?: string }));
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

  const ir = (n: number) => setI(Math.max(0, Math.min(m - 1, n)));
  const t = tarjetas[idx];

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
      <Tarjeta key={t.id} t={t} carreraId={carreraId} pos={idx + 1} total={m} />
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

function Tarjeta({ t, carreraId, pos, total }: { t: TarjetaVista; carreraId: string; pos: number; total: number }) {
  const { estado: e, ejecutar, ocupado } = useGuia();
  const o = e.siguiente.objetivo;
  const ahora = (o.tipo === "reaccion" || o.tipo === "porque") && o.tarjeta_id === t.id;
  const pideEsta = o.tipo === "porque" && o.tarjeta_id === t.id;
  const clave = `reac:${t.id}`;
  return (
    <article className={`gu-realidad ${t.tipo}${ahora ? " ahora" : ""}`} aria-roledescription="tarjeta" aria-label={`${pos} de ${total}: ${t.titulo}`}>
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
            className={`gu-btn mini${t.reaccion?.valor === v ? " sel" : ""}`}
            aria-pressed={t.reaccion?.valor === v}
            aria-busy={ocupado(clave) || undefined}
            onClick={() => void ejecutar({ tipo: "reaccion", tarjeta_id: t.id, valor: v, carrera_id: carreraId }, clave)}
          >
            {ETIQUETA_REACCION[v]}
          </button>
        ))}
      </div>
      {t.reaccion && (
        <div className="gu-porque-box">
          <h4>Tu porqué</h4>
          <Nota
            nota={t.reaccion}
            ctx="lienzo"
            vacio={
              t.obligatoria
                ? pideEsta
                  ? "Rumbo te lo está preguntando en el chat"
                  : "Rumbo te preguntará por qué"
                : "Opcional: si quieres, cuéntalo con «Editar»."
            }
          />
        </div>
      )}
    </article>
  );
}
