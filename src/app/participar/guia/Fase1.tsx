"use client";

// Fase 1 · Punto de partida (sección 3 de docs/guia-ia.md): dónde vives y estudiarías, las
// 8 familias con sus carreras en tus lugares, tus carreras en mente y lo que te presiona.
import { memo, useCallback, useRef, useState } from "react";
import { FichaFamilia } from "@/components/Participante";
import type { CarreraVista, FamiliaFase1, LugarVista, NotaVista, OfertaLugar } from "@/lib/guia-estado";
import { ETIQUETA_PRESION } from "@/lib/guia-textos";
import { MAX_CARRERAS_EN_MENTE, MAX_LUGARES, PRESIONES, type Presion } from "@/lib/guia-tipos";
import { useErrorGeo, useEstado, useGeo, useGuia, useOcupado, useOptimista, useOptimistaDe } from "./contexto";
import Nota from "./Nota";
import Pendientes from "./Pendientes";
import { Viaje } from "./Viaje";

export const ofertaTexto = (o: OfertaLugar[]) =>
  o.length ? o.map((x) => `${x.nombre} ${x.universidades}`).join(", ") : "no se ofrece en tus lugares";

function Fase1() {
  const { avanzarFase2 } = useGuia();
  const pendientes = useEstado((e) => e.pendientes);
  const listo = useEstado((e) => e.avance.fase1.ok);
  return (
    <section className="gu-fase" aria-labelledby="h-fase1">
      <div className="gu-fase-cab">
        <h2 id="h-fase1">1 · Punto de partida</h2>
        <p>Dónde vives, dónde estudiarías, lo que dice tu test, lo que tenías en mente y lo que te presiona.</p>
      </div>
      <Pendientes lista={pendientes} etiqueta="Pendientes de esta fase" />
      <Lugares />
      <Familias />
      <CarrerasEnMente />
      <Presiones />
      <div className="gu-acciones-fase">
        <span className="gu-nota-p">{listo ? "Todo listo para avanzar." : "Completa los pendientes para avanzar."}</span>
        <button type="button" className="gu-btn prim" onClick={avanzarFase2}>
          Conocer la realidad
        </button>
      </div>
    </section>
  );
}

export default memo(Fase1);

// ---------------------------------------------------------------------
// Dónde vives y dónde estudiarías
// ---------------------------------------------------------------------
const Lugares = memo(function Lugares() {
  const { recargarGeo, ejecutar } = useGuia();
  const geo = useGeo();
  const errorGeo = useErrorGeo();
  const o = useEstado((e) => e.siguiente.objetivo);
  const residencia = useEstado((e) => e.residencia);
  const lugares = useEstado((e) => e.lugares);
  const lugaresNoSabe = useEstado((e) => e.lugares_no_sabe);
  const lugaresBusqueda = useEstado((e) => e.lugares_busqueda);
  const notaOsm = useEstado((e) => e.nota_osm);
  const ocupadoResidencia = useOcupado("residencia");
  const ocupadoLugar = useOcupado("lugar:agregar");
  // Departamento elegido en el select antes de elegir la provincia (null = el de la residencia).
  const [depSel, setDepSel] = useState<string | null>(null);
  const depRes = residencia?.departamento.codigo ?? "";
  const dep = depSel ?? depRes;
  const provincias = geo?.find((d) => d.codigo === dep)?.provincias ?? [];
  const provValor = dep === depRes ? (residencia?.provincia.codigo ?? "") : "";
  const elegidos = new Set(lugares.map((l) => l.codigo));
  const lleno = lugares.length >= MAX_LUGARES;

  return (
    <div className="gu-card">
      <h3>Dónde vives y dónde estudiarías</h3>
      {errorGeo && (
        <p className="gu-error-linea" role="alert">
          No se pudieron cargar los departamentos.{" "}
          <button type="button" className="gu-lapiz" onClick={recargarGeo}>
            Reintentar
          </button>
        </p>
      )}
      <div className="gu-fila-campos">
        <div className={`gu-campo${o.tipo === "residencia" ? " ahora" : ""}`}>
          <label htmlFor="sel-dep">Vives en (departamento)</label>
          <select id="sel-dep" value={dep} disabled={!geo} onChange={(ev) => setDepSel(ev.target.value)}>
            <option value="">Elige…</option>
            {geo?.map((d) => (
              <option key={d.codigo} value={d.codigo}>
                {d.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className={`gu-campo${o.tipo === "residencia" ? " ahora" : ""}`}>
          <label htmlFor="sel-prov">Provincia</label>
          <select
            id="sel-prov"
            value={provValor}
            disabled={!dep || !geo}
            aria-busy={ocupadoResidencia || undefined}
            onChange={(ev) => {
              const provincia = ev.target.value;
              if (!provincia) return;
              void ejecutar({ tipo: "residencia", provincia }, "residencia").then((ok) => ok && setDepSel(null));
            }}
          >
            <option value="">Elige…</option>
            {provincias.map((p) => (
              <option key={p.codigo} value={p.codigo}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className={`gu-campo${o.tipo === "lugares" ? " ahora" : ""}`}>
          <label htmlFor="sel-lugar">Te imaginas estudiando en (hasta {MAX_LUGARES})</label>
          <select
            id="sel-lugar"
            value=""
            disabled={!geo || !residencia || lleno}
            aria-describedby={!residencia ? "sel-lugar-ayuda" : undefined}
            aria-busy={ocupadoLugar || undefined}
            onChange={(ev) => {
              const departamento = ev.target.value;
              if (departamento) void ejecutar({ tipo: "agregar_lugar", departamento }, "lugar:agregar");
            }}
          >
            <option value="">{lleno ? "Ya elegiste 3 lugares" : "Añadir departamento…"}</option>
            {geo
              ?.filter((d) => !elegidos.has(d.codigo))
              .map((d) => (
                <option key={d.codigo} value={d.codigo}>
                  {d.nombre}
                </option>
              ))}
          </select>
          {!residencia && (
            <span id="sel-lugar-ayuda" className="gu-nota-p">
              Primero indica dónde vive tu familia.
            </span>
          )}
        </div>
      </div>

      {lugares.length > 0 ? (
        <div className="gu-lugares">
          {lugares.map((l) => (
            <TarjetaLugar key={l.codigo} l={l} ahora={o.tipo === "lejania" && o.departamento === l.codigo} desde={residencia?.provincia.nombre} />
          ))}
        </div>
      ) : lugaresNoSabe ? (
        <div className="gu-vacio">
          Todavía no sabes. Te muestro carreras de {lugaresBusqueda.map((l) => l.nombre).join(", ") || "tu departamento"}.
        </div>
      ) : null}
      <p className="gu-nota-p gu-pie">{notaOsm}.</p>
    </div>
  );
});

const TarjetaLugar = memo(function TarjetaLugar({ l, ahora, desde }: { l: LugarVista; ahora: boolean; desde?: string }) {
  const { ejecutar } = useGuia();
  const clave = `lugar:quitar:${l.codigo}`;
  const ocupado = useOcupado(clave);
  return (
    <article className={`gu-lugar${ahora ? " ahora" : ""}`}>
      <div className="gu-cab">
        <div>
          <h3>{l.nombre}</h3>
          <span className="gu-sub">{l.capital}</span>
        </div>
        <button
          type="button"
          className="gu-quitar"
          aria-label={`Quitar ${l.nombre} de tus lugares`}
          aria-busy={ocupado || undefined}
          onClick={() => void ejecutar({ tipo: "quitar_lugar", departamento: l.codigo }, clave)}
        >
          ×
        </button>
      </div>
      {l.trayecto ? (
        <>
          <Viaje t={l.trayecto} desde={desde} />
          <span className="gu-frec">{l.trayecto.frecuencia}</span>
        </>
      ) : (
        <span className="gu-sub">Aún no tenemos un estimado de viaje para este lugar.</span>
      )}
      {l.nota ? (
        <Nota nota={l.nota} ctx="lienzo" objeto="Cómo te sientes" />
      ) : l.pide_lejania ? (
        <span className="gu-vacio-txt">{ahora ? "Rumbo te lo está preguntando en el chat" : "Rumbo te preguntará cómo te sentirías"}</span>
      ) : null}
    </article>
  );
});

// ---------------------------------------------------------------------
// Las 8 familias
// ---------------------------------------------------------------------
const BotonCarrera = memo(function BotonCarrera({ c }: { c: CarreraVista }) {
  const { ejecutar } = useGuia();
  const clave = `car:${c.id}`;
  const ocupado = useOcupado(clave);
  // Se marca al instante; si el servidor no lo acepta, vuelve a como estaba.
  const enMente = useOptimista<boolean>(clave) ?? c.en_mente;
  return (
    <button
      type="button"
      className="gu-car-add"
      aria-pressed={enMente}
      aria-busy={ocupado || undefined}
      onClick={() =>
        void ejecutar(enMente ? { tipo: "quitar_carrera", carrera_id: c.id } : { tipo: "agregar_carrera", carrera_id: c.id }, clave, !enMente)
      }
    >
      <span>
        {c.nombre} <span className="gu-sub">· {ofertaTexto(c.oferta)}</span>
      </span>
      <span className="gu-car-add-acc">{enMente ? "✓ En tu lista" : "+ Añadir"}</span>
    </button>
  );
});

const Familias = memo(function Familias() {
  const familias = useEstado((e) => e.lienzo.fase1.familias);
  const lb = useEstado((e) => e.lugares_busqueda);
  // Abrir una familia no depende del servidor: es estado local, inmediato.
  const [abierta, setAbierta] = useState<string | null>(null);
  const alternar = useCallback((id: string) => setAbierta((a) => (a === id ? null : id)), []);
  return (
    <div className="gu-card">
      <div className="gu-card-cab">
        <h3>Las 8 familias según tu test</h3>
        <span className="gu-nota-p">
          {lb.length ? `Carreras ofertadas en: ${lb.map((l) => l.nombre).join(", ")}` : "Indica dónde estudiarías para ver carreras"}
        </span>
      </div>
      <div className="gu-fam-lista">
        {familias.map((f) => (
          <FilaFamilia key={f.id} f={f} abierta={abierta === f.id} alternar={alternar} />
        ))}
      </div>
    </div>
  );
});

const FilaFamilia = memo(function FilaFamilia({ f, abierta, alternar }: { f: FamiliaFase1; abierta: boolean; alternar: (id: string) => void }) {
  const id = `fam-${f.id}`;
  return (
    <div>
      <button type="button" className={`gu-fam-fila${f.top ? " top" : ""}`} aria-expanded={abierta} aria-controls={id} onClick={() => alternar(f.id)}>
        <span className="gu-fam-n">
          {f.nombre}
          {f.top && <span className="gu-badge-top">TOP {f.top}</span>}
        </span>
        <span className="gu-barra" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(100, f.afinidad))}%` }} />
        </span>
        <b className="num">
          {f.afinidad}
          <span className="sr"> de afinidad</span>
        </b>
        <span className="gu-chev" aria-hidden="true">
          {abierta ? "▾" : "▸"}
        </span>
      </button>
      {abierta && (
        <div id={id} className="gu-fam-detalle">
          {f.descripcion && <p className="small sub2">{f.descripcion}</p>}
          <FichaFamilia ficha={f.ficha} className="gu-ficha" />
          <div>
            <h4>Carreras en tus lugares</h4>
            {f.carreras.length ? (
              <div className="gu-car-oferta">
                {f.carreras.map((c) => (
                  <BotonCarrera key={c.id} c={c} />
                ))}
              </div>
            ) : (
              <span className="gu-vacio-txt">Ninguna se ofrece en tus lugares.</span>
            )}
            {f.otras_carreras > 0 && (
              <p className="gu-nota-p" style={{ marginTop: 6 }}>
                {f.otras_carreras === 1
                  ? "1 carrera más de esta familia en otros departamentos."
                  : `${f.otras_carreras} carreras más de esta familia en otros departamentos.`}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

// ---------------------------------------------------------------------
// Tus carreras en mente
// ---------------------------------------------------------------------
function Buscador({ lleno }: { lleno: boolean }) {
  const { ejecutar } = useGuia();
  const evaluacionId = useEstado((e) => e.evaluacion_id);
  const carrerasEnMente = useEstado((e) => e.carreras_en_mente);
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<CarreraVista[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const ultimo = useRef(0);

  const limpiar = () => {
    window.clearTimeout(timer.current);
    ultimo.current++;
    setQ("");
    setResultados(null);
    setError(null);
  };

  const cambiar = (v: string) => {
    setQ(v);
    window.clearTimeout(timer.current);
    const t = v.trim();
    if (t.length < 2) {
      ultimo.current++;
      setResultados(null);
      setError(null);
      return;
    }
    timer.current = window.setTimeout(async () => {
      const n = ++ultimo.current;
      try {
        const r = await fetch(`/api/guia/carreras?evaluacion=${encodeURIComponent(evaluacionId)}&q=${encodeURIComponent(t)}`);
        const j = await r.json().catch(() => ({}));
        if (n !== ultimo.current) return;
        if (!r.ok) {
          setError(j.error ?? "No se pudo buscar la carrera. Intenta de nuevo.");
          setResultados([]);
        } else {
          setError(null);
          setResultados((j.carreras ?? []) as CarreraVista[]);
        }
      } catch {
        if (n !== ultimo.current) return;
        setError("No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.");
        setResultados([]);
      }
    }, 250);
  };

  const visibles = resultados?.filter((c) => !c.en_mente && !carrerasEnMente.some((x) => x.id === c.id)) ?? null;

  return (
    <div className="gu-buscador" onKeyDown={(ev) => ev.key === "Escape" && limpiar()}>
      <label className="sr" htmlFor="buscar-carrera">
        Buscar carrera en todo el país
      </label>
      <input
        id="buscar-carrera"
        type="search"
        placeholder={lleno ? `Ya tienes ${MAX_CARRERAS_EN_MENTE} carreras: quita una para añadir otra` : "Busca una carrera de todo el país"}
        autoComplete="off"
        maxLength={60}
        disabled={lleno}
        value={q}
        aria-controls="buscar-resultados"
        onChange={(ev) => cambiar(ev.target.value)}
      />
      {visibles !== null && q.trim().length >= 2 && (
        <div className="gu-resultados" id="buscar-resultados" role="region" aria-label="Resultados de la búsqueda" aria-live="polite">
          {error ? (
            <div className="gu-vacio">{error}</div>
          ) : visibles.length ? (
            visibles.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  limpiar();
                  void ejecutar({ tipo: "agregar_carrera", carrera_id: c.id }, `car:${c.id}`);
                }}
              >
                <span>{c.nombre}</span>
                <small>{ofertaTexto(c.oferta)}</small>
              </button>
            ))
          ) : (
            <div className="gu-vacio">No está en el catálogo. Prueba con otro nombre o mira las familias.</div>
          )}
        </div>
      )}
    </div>
  );
}

const CarrerasEnMente = memo(function CarrerasEnMente() {
  const o = useEstado((e) => e.siguiente.objetivo);
  const carreras = useEstado((e) => e.carreras_en_mente);
  const noSabe = useEstado((e) => e.no_sabe_carreras);
  const lleno = carreras.length >= MAX_CARRERAS_EN_MENTE;
  return (
    <div className="gu-card">
      <div className="gu-card-cab">
        <h3>Tus carreras en mente</h3>
        <span className="gu-nota-p">
          {carreras.length}/{MAX_CARRERAS_EN_MENTE}
        </span>
      </div>
      <Buscador lleno={lleno} />
      {carreras.length ? (
        <div className="gu-mente">
          {carreras.map((c) => (
            <TarjetaMente key={c.id} c={c} ahora={o.tipo === "motivo" && o.carrera_id === c.id} />
          ))}
        </div>
      ) : (
        <div className="gu-vacio">{noSabe ? "Dijiste que todavía no sabes; añade alguna que te dé curiosidad." : "Aún no elegiste ninguna."}</div>
      )}
    </div>
  );
});

const TarjetaMente = memo(function TarjetaMente({ c, ahora }: { c: CarreraVista & { motivo: NotaVista | null }; ahora: boolean }) {
  const { ejecutar } = useGuia();
  const clave = `car:${c.id}`;
  const ocupado = useOcupado(clave);
  return (
    <article className={`gu-mente-card${ahora ? " ahora" : ""}`}>
      <div className="gu-cab">
        <div>
          <h3>{c.nombre}</h3>
          <span className="gu-sub">
            {c.familia ?? "Sin familia asignada"} · {ofertaTexto(c.oferta)}
          </span>
        </div>
        <button
          type="button"
          className="gu-quitar"
          aria-label={`Quitar ${c.nombre} de tus carreras`}
          aria-busy={ocupado || undefined}
          onClick={() => void ejecutar({ tipo: "quitar_carrera", carrera_id: c.id }, clave)}
        >
          ×
        </button>
      </div>
      <h4>Por qué</h4>
      {c.motivo ? (
        <Nota nota={c.motivo} ctx="lienzo" />
      ) : (
        <span className="gu-vacio-txt">{ahora ? "Rumbo te lo está preguntando en el chat" : "Rumbo te lo preguntará"}</span>
      )}
    </article>
  );
});

// ---------------------------------------------------------------------
// ¿Algo te presiona al elegir?
// ---------------------------------------------------------------------
/** Lista nueva al tocar una presión; «Nada en especial» va sola. */
function alternar(actual: readonly string[], p: Presion): Presion[] {
  const l = actual as Presion[];
  if (p === "nada") return l.includes("nada") ? [] : ["nada"];
  const sin = l.filter((x) => x !== "nada");
  return sin.includes(p) ? sin.filter((x) => x !== p) : [...sin, p];
}

const Presiones = memo(function Presiones() {
  const servidor = useEstado((e) => e.presiones);
  const notas = useEstado((e) => e.notas);
  // Al tocar un chip, todos muestran al instante la lista nueva; si falla, vuelven a la del servidor.
  const presiones = useOptimistaDe<string[]>("pres:") ?? servidor;
  const marcadas = presiones.filter((p) => p !== "nada");
  return (
    <div className="gu-card">
      <div className="gu-card-cab">
        <h3>¿Algo te presiona al elegir?</h3>
        <span className="gu-nota-p">Opcional · puedes marcar varias</span>
      </div>
      <div className="gu-chips-op" role="group" aria-label="Lo que te presiona al elegir">
        {PRESIONES.map((p) => (
          <ChipPresion key={p} p={p} presiones={presiones} />
        ))}
      </div>
      {marcadas.length > 0 && (
        <>
          <h4>Lo que te presiona</h4>
          {marcadas.map((p) => {
            const n = notas.find((x) => x.tipo === "presion" && x.presion === p);
            return n ? (
              <Nota key={p} nota={n} ctx="lienzo" objeto={ETIQUETA_PRESION[p]} />
            ) : (
              <div key={p} className="gu-nota">
                <span className="gu-nota-obj">{ETIQUETA_PRESION[p]}</span>
                <span className="gu-vacio-txt">Rumbo te preguntará por qué</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
});

function ChipPresion({ p, presiones }: { p: Presion; presiones: readonly string[] }) {
  const { ejecutar } = useGuia();
  const clave = `pres:${p}`;
  const ocupado = useOcupado(clave);
  return (
    <button
      type="button"
      className="gu-chip-op"
      aria-pressed={presiones.includes(p)}
      aria-busy={ocupado || undefined}
      // La lista se arma al enviar, con el estado más reciente (las acciones van en cola).
      onClick={() => void ejecutar((actual) => ({ tipo: "presiones", lista: alternar(actual.presiones, p) }), clave, alternar(presiones, p))}
    >
      {ETIQUETA_PRESION[p]}
    </button>
  );
}
