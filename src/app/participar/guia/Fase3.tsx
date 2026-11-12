"use client";

// Fase 3 · Abre y elige (docs/guia-ia.md): las carreras que Rumbo sugiere, cada una con su
// razón y el mismo lienzo de la fase 2 (tarjetas, porqué y eje), y «Tu balanza»: entre 2 y 5
// carreras para comparar en la fase 4. Al final, el cierre provisional.
import { memo } from "react";
import type { CandidataVista, SugeridaVista } from "@/lib/guia-estado";
import { useEstado, useGuia, useOcupado, useOptimista, useOptimistaDe } from "./contexto";
import { Foco, PestanaFoco } from "./Fase2";

const ORIGEN: Record<CandidataVista["origen"], string> = {
  mente: "Tu carrera",
  test: "De tu test",
  sugerida: "Sugerida por Rumbo",
};

function Fase3() {
  const { ejecutar, terminar } = useGuia();
  const l = useEstado((e) => e.lienzo.fase3);
  const focos = useEstado((e) => e.focos);
  const focoServidor = useEstado((e) => e.foco_actual);
  const cierre = useEstado((e) => e.cierre);
  const ocupadoAtras = useOcupado("ir_fase:2");
  const ocupadoTerminar = useOcupado("terminar");
  const focoActual = useOptimistaDe<string>("foco:") ?? focoServidor;
  if (!l) return null;
  const sugerida = l.sugeridas.find((s) => s.carrera.id === focoActual) ?? null;

  return (
    <section className="gu-fase" aria-labelledby="h-fase3">
      <div className="gu-fase-cab">
        <h2 id="h-fase3">3 · Abre y elige</h2>
        <p>Carreras que no tenías en tu lista y que podrían encajar con lo que me contaste. Revísalas y elige cuáles comparar.</p>
      </div>

      {l.sugeridas.length && l.foco ? (
        <>
          <div className="gu-focos" role="tablist" aria-label="Carrera sugerida en foco">
            {focos.map((f) => (
              <PestanaFoco key={f.carrera_id} f={f} sel={f.carrera_id === focoActual} />
            ))}
          </div>
          <div id="panel-foco" role="tabpanel" aria-label={l.foco.foco.nombre} className="gu-fase">
            {sugerida && <Razon s={sugerida} />}
            <Foco key={l.foco.foco.id} l={l.foco} />
          </div>
        </>
      ) : (
        <div className="gu-vacio">No encontré otras carreras de tus familias más afines en tus lugares. Elige abajo cuáles quieres comparar.</div>
      )}

      <Balanza />

      {cierre && (
        <div className="gu-cierre" aria-labelledby="h-cierre">
          <h3 id="h-cierre">Tu resumen</h3>
          <p>{cierre.texto}</p>
          <p className="gu-nota-p">La comparación en la balanza llegará en la siguiente fase. Al terminar la guía pasas a la encuesta; tus respuestas quedan guardadas.</p>
        </div>
      )}

      <div className="gu-acciones-fase">
        <button
          type="button"
          className="gu-btn"
          aria-busy={ocupadoAtras || undefined}
          onClick={() => void ejecutar({ tipo: "ir_fase", fase: 2 }, "ir_fase:2")}
        >
          Atrás
        </button>
        <button type="button" className="gu-btn prim" aria-busy={ocupadoTerminar || undefined} onClick={terminar}>
          Terminar la guía
        </button>
      </div>
    </section>
  );
}

export default memo(Fase3);

function Razon({ s }: { s: SugeridaVista }) {
  return (
    <div className="gu-card gu-razon">
      <h3>Por qué te la sugiero</h3>
      <p>{s.razon}</p>
      <span className="gu-nota-p">
        {s.origen === "ia" ? "Lo pensó Rumbo con lo que me contaste. Compruébalo en las tarjetas." : "Es de una de tus familias más afines y se ofrece en tus lugares."}
      </span>
    </div>
  );
}

const Balanza = memo(function Balanza() {
  const l = useEstado((e) => e.lienzo.fase3);
  if (!l) return null;
  const { min, max, elegidas } = l.balanza;
  return (
    <div className="gu-card gu-balanza" aria-labelledby="h-balanza">
      <div className="gu-balanza-cab">
        <h3 id="h-balanza">Tu balanza</h3>
        <span className={`gu-prog${elegidas >= min ? " ok" : ""}`}>
          {elegidas}/{max}
          <span className="sr"> elegidas</span>
        </span>
      </div>
      <p className="gu-sub">
        {min >= 2
          ? `Elige entre ${min} y ${max} carreras para comparar: tus carreras y las que te sugerí. En la siguiente fase las pondremos lado a lado.`
          : "Elige la carrera que quieras llevar a la siguiente fase."}
      </p>
      {l.candidatas.length ? (
        <ul className="gu-balanza-lista">
          {l.candidatas.map((c) => (
            <Candidata key={c.id} c={c} lleno={elegidas >= max} />
          ))}
        </ul>
      ) : (
        <span className="gu-vacio-txt">Aún no hay carreras que poner en la balanza.</span>
      )}
    </div>
  );
});

const Candidata = memo(function Candidata({ c, lleno }: { c: CandidataVista; lleno: boolean }) {
  const { ejecutar, avisarEnChat } = useGuia();
  const clave = `finalista:${c.id}`;
  const ocupado = useOcupado(clave);
  const marcada = useOptimista<boolean>(clave) ?? c.seleccionada;
  const id = `fin-${c.id}`;
  return (
    <li className={`gu-balanza-item${marcada ? " sel" : ""}`}>
      <input
        id={id}
        type="checkbox"
        checked={marcada}
        aria-busy={ocupado || undefined}
        onChange={() => {
          if (!marcada && lleno) {
            avisarEnChat("Ya tienes 5 carreras en la balanza. Quita una para añadir otra.");
            return;
          }
          void ejecutar({ tipo: "finalista", carrera_id: c.id, valor: !marcada }, clave, !marcada);
        }}
      />
      <label htmlFor={id}>
        <b>{c.nombre}</b>
        <span className="gu-sub">
          {ORIGEN[c.origen]}
          {c.familia ? ` · ${c.familia}` : ""}
          {c.oferta.length ? ` · ${c.oferta.map((o) => `${o.nombre} ${o.universidades}`).join(", ")}` : " · no se ofrece en tus lugares"}
        </span>
      </label>
    </li>
  );
});
