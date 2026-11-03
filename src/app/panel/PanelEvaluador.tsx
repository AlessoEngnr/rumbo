"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { BarrasH, BarrasV, Leyenda, maxRedondo, type Serie } from "@/components/Graficos";
import { mensaje, pedir } from "@/lib/pedir";
import { DIMENSION_INFO } from "@/lib/perfil";
import { DIMENSIONES } from "@/lib/test";
import {
  FILTRO_EDAD,
  GRUPOS,
  GRUPO_INFO,
  META_POR_GRUPO,
  META_TOTAL,
  filtrosAQuery,
  type Filtros,
  type Grupo,
  type RespuestaResultados,
  type RespuestaResumen,
  type SesionReciente,
} from "@/lib/panel-resultados";

export type Pestana = "avance" | "resultados";
const PESTANAS: [Pestana, string][] = [
  ["avance", "Avance"],
  ["resultados", "Resultados vocacionales"],
];

const SERIES: Record<Grupo, Serie> = {
  pre: { nombre: GRUPO_INFO.pre.nombre, color: GRUPO_INFO.pre.color },
  uni: { nombre: GRUPO_INFO.uni.nombre, color: GRUPO_INFO.uni.color },
};

const fmt = (x: number | null | undefined, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? "—" : x.toFixed(d));
const fmtPct = (x: number | null) => (x === null ? "—" : `${fmt(x, 0)}%`);
const diaMes = (fecha: string) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
const fechaHora = (iso: string) =>
  new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));

/** Carga una ruta del panel; vuelve a pedir cuando cambia la URL y descarta respuestas viejas. */
function useDatos<T>(url: string) {
  const [estado, setEstado] = useState<{ url: string; datos?: T; error?: string } | null>(null);
  const ultima = useRef(url);
  useEffect(() => {
    ultima.current = url;
    pedir<T>(url).then(
      (datos) => {
        if (ultima.current === url) setEstado({ url, datos });
      },
      (e) => {
        if (ultima.current === url) setEstado({ url, error: mensaje(e) });
      },
    );
  }, [url]);
  return {
    datos: estado?.datos,
    error: estado?.url === url ? estado.error : undefined,
    cargando: estado?.url !== url,
  };
}

export default function PanelEvaluador({ inicial }: { inicial: Pestana }) {
  const [pestana, setPestana] = useState<Pestana>(inicial);
  const botones = useRef<(HTMLButtonElement | null)[]>([]);

  function elegir(p: Pestana) {
    setPestana(p);
    const url = new URL(window.location.href);
    if (p === "avance") url.searchParams.delete("pestana");
    else url.searchParams.set("pestana", p);
    window.history.replaceState(null, "", url);
  }

  // Flechas izquierda/derecha entre pestañas (patrón ARIA de tabs).
  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = PESTANAS.findIndex(([p]) => p === pestana);
    const j = (i + (e.key === "ArrowRight" ? 1 : PESTANAS.length - 1)) % PESTANAS.length;
    elegir(PESTANAS[j][0]);
    botones.current[j]?.focus();
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Secciones del panel" onKeyDown={teclas}>
        {PESTANAS.map(([p, nombre], i) => (
          <button
            key={p}
            ref={(el) => {
              botones.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${p}`}
            aria-selected={pestana === p}
            aria-controls={`panel-${p}`}
            tabIndex={pestana === p ? 0 : -1}
            onClick={() => elegir(p)}
          >
            {nombre}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${pestana}`}
        aria-labelledby={`tab-${pestana}`}
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        {pestana === "avance" ? <Avance /> : <Resultados />}
      </div>
    </>
  );
}

function Estado({ cargando, error, vacio }: { cargando: boolean; error?: string; vacio: boolean }) {
  if (error) return <p className="chip chip-bad">{error}</p>;
  if (cargando && vacio) return <p className="muted">Cargando…</p>;
  return null;
}

// ---------------------------------------------------------------------
// Avance
// ---------------------------------------------------------------------

function Avance() {
  const { datos: r, error, cargando } = useDatos<RespuestaResumen>("/api/panel/resumen");
  if (!r) return <Estado cargando={cargando} error={error} vacio />;

  const validas = (g: Grupo) => r.grupos[g].validas;
  const total = validas("pre") + validas("uni");
  const faltanTotal = GRUPOS.reduce((s, g) => s + Math.max(0, META_POR_GRUPO - validas(g)), 0);
  const excluidas = GRUPOS.reduce((s, g) => s + r.grupos[g].excluidas, 0);

  return (
    <>
      <div aria-live="polite">{error && <p className="chip chip-bad">{error}</p>}</div>
      <section className="panel" aria-labelledby="t-meta">
        <div className="sec-head">
          <h2 id="t-meta" style={{ fontSize: 20 }}>
            Avance hacia la meta
          </h2>
          <span className="muted small">
            {faltanTotal === 0
              ? "Meta cumplida en ambos grupos"
              : `Faltan ${faltanTotal} evaluaciones válidas para cerrar el estudio`}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <span className="bignum num" style={{ fontSize: 52 }}>
            {total}
          </span>
          <span className="muted" style={{ fontSize: 17 }}>
            de {META_TOTAL} evaluaciones válidas
          </span>
        </div>
        <div
          className="track"
          role="img"
          aria-label={`Válidas: ${validas("pre")} preuniversitarios y ${validas("uni")} universitarios de ${META_TOTAL}`}
        >
          {GRUPOS.map((g) => (
            <span
              key={g}
              title={`${GRUPO_INFO[g].nombre}: ${validas(g)}`}
              style={{ width: `${(Math.min(validas(g), META_POR_GRUPO) / META_TOTAL) * 100}%`, background: GRUPO_INFO[g].color }}
            />
          ))}
        </div>
        <Leyenda series={GRUPOS.map((g) => SERIES[g])} />
      </section>

      <div className="cols">
        {GRUPOS.map((g) => {
          const c = r.grupos[g];
          const faltan = META_POR_GRUPO - c.validas;
          return (
            <section key={g} className="panel" aria-labelledby={`t-meta-${g}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h2 id={`t-meta-${g}`}>
                  <i className="sw" style={{ background: GRUPO_INFO[g].color }} />
                  {GRUPO_INFO[g].nombre}
                </h2>
                {faltan <= 0 ? (
                  <span className="chip chip-good">Meta cumplida</span>
                ) : (
                  <span className="chip chip-warn">Faltan {faltan}</span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span className="bignum num" style={{ fontSize: 40 }}>
                  {c.validas}
                </span>
                <span className="muted">de {META_POR_GRUPO} válidas</span>
              </div>
              <div className="progress" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (c.validas / META_POR_GRUPO) * 100)}%`, background: GRUPO_INFO[g].color }} />
              </div>
              <div className="muted small num">
                {c.excluidas} {c.excluidas === 1 ? "excluida" : "excluidas"} · {c.en_curso} en curso
              </div>
            </section>
          );
        })}
      </div>

      <div className="kpis">
        <Kpi etiqueta="Excluidas" valor={String(excluidas)} />
        <Kpi etiqueta="Duración media" valor={r.duracion_media_min === null ? "—" : `${fmt(r.duracion_media_min, 0)} min`} />
        <Kpi etiqueta="SUS medio (todos)" valor={fmt(r.sus_medio)} />
        <Kpi etiqueta="Propuestas IA aceptadas" valor={fmtPct(r.propuestas.pct)} titulo={`${r.propuestas.aceptadas} de ${r.propuestas.total}`} />
      </div>

      <div className="cols">
        <section className="panel" aria-labelledby="t-dia">
          <div>
            <h2 id="t-dia">Evaluaciones por día</h2>
            <div className="sub">Válidas, por grupo y día de cierre</div>
          </div>
          <Leyenda series={GRUPOS.map((g) => SERIES[g])} />
          {r.por_dia.length ? (
            <BarrasV
              categorias={r.por_dia.map((d) => diaMes(d.fecha))}
              series={GRUPOS.map((g) => SERIES[g])}
              valores={GRUPOS.map((g) => r.por_dia.map((d) => d[g]))}
              etiqueta="Evaluaciones válidas por día y grupo"
              entero
            />
          ) : (
            <p className="muted">Aún no hay evaluaciones válidas.</p>
          )}
        </section>

        <section className="panel" aria-labelledby="t-ultimas">
          <div>
            <h2 id="t-ultimas">Últimas sesiones</h2>
            <div className="sub">Las más recientes primero</div>
          </div>
          {r.ultimas.length ? <TablaSesiones filas={r.ultimas} /> : <p className="muted">Aún no hay sesiones.</p>}
        </section>
      </div>
    </>
  );
}

function Kpi({ etiqueta, valor, titulo }: { etiqueta: string; valor: string; titulo?: string }) {
  return (
    <div className="kpi" title={titulo}>
      <span className="l">{etiqueta}</span>
      <span className="v num">{valor}</span>
    </div>
  );
}

function TablaSesiones({ filas }: { filas: SesionReciente[] }) {
  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Código</th>
            <th>Grupo</th>
            <th>Inicio</th>
            <th className="r">SUS</th>
            <th>Mejor afinidad</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((s) => (
            <tr key={s.codigo}>
              <td className="num">{s.codigo}</td>
              <td>
                <i className="sw" style={{ background: GRUPO_INFO[s.grupo].color }} />
                {GRUPO_INFO[s.grupo].corto}
              </td>
              <td className="num">{fechaHora(s.iniciada_at)}</td>
              <td className="r num">{fmt(s.sus)}</td>
              <td className={s.mejor_familia ? undefined : "muted"}>{s.mejor_familia ?? "Sin perfil"}</td>
              <td>
                {s.estado === "completa" ? (
                  <span className="chip chip-good">Válida</span>
                ) : s.estado === "excluida" ? (
                  <span className="chip chip-bad">{s.motivo_exclusion ?? "Excluida"}</span>
                ) : (
                  <span className="chip chip-mute">En curso</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------
// Resultados vocacionales
// ---------------------------------------------------------------------

function Resultados() {
  const [filtros, setFiltros] = useState<Filtros>({});
  const qs = filtrosAQuery(filtros);
  const { datos: r, error, cargando } = useDatos<RespuestaResultados>(`/api/panel/resultados${qs ? `?${qs}` : ""}`);
  const grupos = filtros.grupo ? [filtros.grupo] : GRUPOS;
  const series = grupos.map((g) => SERIES[g]);

  return (
    <>
      <BarraFiltros filtros={filtros} onCambio={setFiltros} n={cargando ? null : (r?.n ?? null)} />
      <div aria-live="polite">{error && <p className="chip chip-bad">{error}</p>}</div>
      {!r ? (
        <Estado cargando={cargando} error={undefined} vacio />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, opacity: cargando ? 0.6 : 1 }} aria-busy={cargando}>
          <div className="kpis">
            <Kpi etiqueta="Evaluaciones válidas en el filtro" valor={String(r.n)} />
            <Kpi
              etiqueta="Carrera actual = mejor afinidad (uni)"
              valor={fmtPct(r.coincidencia.top1.pct)}
              titulo={`${r.coincidencia.top1.n} de ${r.coincidencia.n} universitarios`}
            />
            <Kpi
              etiqueta="Carrera actual en el top 3 (uni)"
              valor={fmtPct(r.coincidencia.top3.pct)}
              titulo={`${r.coincidencia.top3.n} de ${r.coincidencia.n} universitarios`}
            />
            <Kpi
              etiqueta="Cambio medio del perfil"
              valor={r.cambio_medio.todos === null ? "—" : `${fmt(r.cambio_medio.todos, 0)} pts`}
              titulo="Suma de |final − test| en las 6 dimensiones, promedio por persona"
            />
          </div>

          {r.n === 0 ? (
            <section className="panel">
              <p className="muted">No hay evaluaciones válidas con estos filtros.</p>
            </section>
          ) : (
            <>
              <section className="panel" aria-labelledby="t-familia">
                <div>
                  <h2 id="t-familia">Familia con mejor afinidad</h2>
                  <div className="sub">% de participantes de cada grupo cuyo top 1 es esa familia</div>
                </div>
                <Leyenda series={series} />
                <BarrasH
                  series={series}
                  max={maxRedondo(Math.max(1, ...r.familia_top1.flatMap((f) => grupos.map((g) => f.grupos[g].pct ?? 0))))}
                  filas={r.familia_top1.map((f) => ({
                    etiqueta: f.nombre,
                    valores: grupos.map((g) => f.grupos[g].pct ?? 0),
                    textos: grupos.map((g) => `${fmtPct(f.grupos[g].pct)} (${f.grupos[g].n})`),
                  }))}
                />
              </section>

              <div className="cols">
                <section className="panel" aria-labelledby="t-holland">
                  <div>
                    <h2 id="t-holland">Primera letra del código Holland</h2>
                    <div className="sub">Perfil final, número de participantes</div>
                  </div>
                  <Leyenda series={series} />
                  <BarrasV
                    categorias={DIMENSIONES.map((k) => `${k} · ${DIMENSION_INFO[k].nombre.slice(0, 5)}.`)}
                    cortas={[...DIMENSIONES]}
                    series={series}
                    valores={grupos.map((g) => r.holland.map((h) => h.grupos[g]))}
                    etiqueta="Primera letra del código Holland por grupo"
                    entero
                  />
                </section>

                <section className="panel" aria-labelledby="t-cambio">
                  <div>
                    <h2 id="t-cambio">Cambio del perfil (test → final)</h2>
                    <div className="sub">Suma de |final − test| en las 6 dimensiones, promedio por persona</div>
                  </div>
                  <Leyenda series={series} />
                  <BarrasH
                    series={series}
                    filas={[{ etiqueta: "Cambio medio", valores: grupos.map((g) => r.cambio_medio[g] ?? 0), textos: grupos.map((g) => (r.cambio_medio[g] === null ? "—" : `${fmt(r.cambio_medio[g])} pts`)) }]}
                    max={maxRedondo(Math.max(1, ...grupos.map((g) => r.cambio_medio[g] ?? 0)))}
                  />
                  <p className="muted small">
                    {r.origen_perfil.guardado} perfiles finales guardados · {r.origen_perfil.calculado} calculados con el test y las
                    propuestas aceptadas.
                  </p>
                </section>
              </div>

              <section className="panel" aria-labelledby="t-riasec">
                <div>
                  <h2 id="t-riasec">Perfil RIASEC medio</h2>
                  <div className="sub">Puntaje final promedio (0–100) por dimensión</div>
                </div>
                <Leyenda series={series} />
                <BarrasH
                  series={series}
                  max={100}
                  texto={(v) => fmt(v)}
                  filas={DIMENSIONES.map((k) => ({
                    etiqueta: `${k} · ${DIMENSION_INFO[k].nombre}`,
                    valores: grupos.map((g) => r.perfil_medio[g]?.[k] ?? 0),
                    textos: grupos.map((g) => fmt(r.perfil_medio[g]?.[k] ?? null)),
                  }))}
                />
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}

function BarraFiltros({ filtros, onCambio, n }: { filtros: Filtros; onCambio: (f: Filtros) => void; n: number | null }) {
  const sel = <K extends keyof Filtros>(clave: K, id: string, etiqueta: string, opciones: [string, string][]) => (
    <div className="field">
      <label htmlFor={id}>{etiqueta}</label>
      <select
        id={id}
        className="input"
        value={filtros[clave] ?? ""}
        onChange={(e) => onCambio({ ...filtros, [clave]: e.target.value || undefined })}
      >
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="filters" role="group" aria-label="Filtros">
      {sel("grupo", "fl-g", "Grupo", [
        ["", "Ambos grupos"],
        ["pre", "Preuniversitarios"],
        ["uni", "Universitarios"],
      ])}
      {sel("institucion", "fl-i", "Institución", [
        ["", "Todas"],
        ["publica", "Pública"],
        ["privada", "Privada"],
      ])}
      {sel("orientacion", "fl-p", "Orientación previa", [
        ["", "Todos"],
        ["si", "Sí recibió"],
        ["no", "No recibió"],
      ])}
      {sel("edad", "fl-a", "Edad", [["", "Todas"], ...Object.entries(FILTRO_EDAD).map(([v, o]): [string, string] => [v, o.etiqueta])])}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambio({})}>
        Limpiar
      </button>
      <span className="muted num small" style={{ marginLeft: "auto", alignSelf: "center" }} aria-live="polite">
        {n === null ? "Cargando…" : `${n} evaluaciones`}
      </span>
    </div>
  );
}
