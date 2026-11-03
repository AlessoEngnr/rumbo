"use client";

// Pestaña Usabilidad (SUS) del panel (HU14), según A.sus del prototipo v2.
import { BarrasH, BarrasV, Leyenda, Puntos } from "@/components/Graficos";
import { GRUPOS, GRUPO_INFO, filtrosAQuery, type Filtros } from "@/lib/panel-resultados";
import {
  BANGOR,
  SUS_CORTO,
  SUS_REFERENCIA,
  adjetivoBangor,
  susNegativo,
  type RespuestaUsabilidad,
  type ResumenSus,
} from "@/lib/panel-estadistica";
import { BarraFiltros, Estado, SERIES, fmt, useDatos } from "./comun";

const TRAMOS = Array.from({ length: 10 }, (_, i) => i * 10);

export default function PestanaUsabilidad({ filtros, onFiltros }: { filtros: Filtros; onFiltros: (f: Filtros) => void }) {
  const qs = filtrosAQuery(filtros);
  const { datos: r, error, cargando } = useDatos<RespuestaUsabilidad>(`/api/panel/usabilidad${qs ? `?${qs}` : ""}`);
  const grupos = filtros.grupo ? [filtros.grupo] : GRUPOS;
  const series = grupos.map((g) => SERIES[g]);
  const n = r ? grupos.reduce((s, g) => s + r.grupos[g].n, 0) : null;

  return (
    <>
      <BarraFiltros filtros={filtros} onCambio={onFiltros} n={cargando ? null : n} />
      <div aria-live="polite">{error && <p className="chip chip-bad">{error}</p>}</div>
      {!r ? (
        <Estado cargando={cargando} vacio />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, opacity: cargando ? 0.6 : 1 }} aria-busy={cargando}>
          <div className="cols">
            {grupos.map((g) => (
              <TarjetaGrupo key={g} nombre={GRUPO_INFO[g].nombre} color={GRUPO_INFO[g].color} s={r.grupos[g]} />
            ))}
          </div>

          {n === 0 ? (
            <section className="panel">
              <p className="muted">No hay evaluaciones válidas con SUS para estos filtros.</p>
            </section>
          ) : (
            <>
              <section className="panel" aria-labelledby="t-dist">
                <div>
                  <h2 id="t-dist">Distribución de puntajes</h2>
                  <div className="sub">
                    Cada punto es un participante · caja = rango intercuartílico · ▼ = media · líneas punteadas = escala
                    adjetival de Bangor
                  </div>
                </div>
                <Puntos
                  etiqueta="Puntajes SUS por participante y grupo"
                  // Aceptable, Bueno y Excelente (Pobre queda fuera para no saturar el eje).
                  lineas={BANGOR.filter((b) => b.nombre !== "Pobre").reverse().map((b) => ({ valor: b.min, nombre: b.nombre }))}
                  filas={grupos.map((g) => ({
                    nombre: GRUPO_INFO[g].corto,
                    color: GRUPO_INFO[g].color,
                    valores: r.grupos[g].puntos.map((p) => p.sus),
                    codigos: r.grupos[g].puntos.map((p) => p.codigo),
                  }))}
                />
              </section>

              <div className="cols">
                <section className="panel" aria-labelledby="t-hist">
                  <div>
                    <h2 id="t-hist">Histograma</h2>
                    <div className="sub">Participantes por tramo de puntaje SUS</div>
                  </div>
                  <Leyenda series={series} />
                  <BarrasV
                    categorias={TRAMOS.map((t) => `${t}–${t + 10}`)}
                    cortas={TRAMOS.map(String)}
                    series={series}
                    valores={grupos.map((g) => r.grupos[g].histograma)}
                    etiqueta="Histograma de puntajes SUS por grupo"
                    entero
                  />
                </section>

                <section className="panel" aria-labelledby="t-items">
                  <div>
                    <h2 id="t-items">Promedio por ítem</h2>
                    <div className="sub">Escala 1–5 · en los ítems (−) un valor bajo es mejor</div>
                  </div>
                  <Leyenda series={series} />
                  <BarrasH
                    series={series}
                    max={5}
                    filas={SUS_CORTO.map((t, i) => ({
                      etiqueta: `${i + 1}. ${t}${susNegativo(i) ? " (−)" : ""}`,
                      valores: grupos.map((g) => r.grupos[g].items[i] ?? 0),
                      textos: grupos.map((g) => fmt(r.grupos[g].items[i], 2)),
                    }))}
                  />
                </section>
              </div>

              <section className="panel" aria-labelledby="t-util">
                <div>
                  <h2 id="t-util">Utilidad percibida del resultado</h2>
                  <div className="sub">
                    Pregunta final (1 = nada útil, 5 = muy útil), número de participantes ·{" "}
                    {grupos.map((g) => `${GRUPO_INFO[g].corto} x̄ ${fmt(r.grupos[g].utilidad_media, 2)}`).join(" · ")}
                  </div>
                </div>
                <Leyenda series={series} />
                <BarrasV
                  categorias={["1", "2", "3", "4", "5"]}
                  series={series}
                  valores={grupos.map((g) => r.grupos[g].utilidad)}
                  etiqueta="Utilidad percibida por grupo"
                  alto={200}
                  entero
                />
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}

function TarjetaGrupo({ nombre, color, s }: { nombre: string; color: string; s: ResumenSus }) {
  if (!s.n || s.media === null) {
    return (
      <section className="panel">
        <h2>
          <i className="sw" style={{ background: color }} />
          {nombre}
        </h2>
        <p className="muted">Sin datos con estos filtros.</p>
      </section>
    );
  }
  const adj = adjetivoBangor(s.media);
  return (
    <section className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h2>
          <i className="sw" style={{ background: color }} />
          {nombre}
        </h2>
        <span className={`chip chip-${adj.tono}`}>{adj.nombre}</span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span className="bignum num" style={{ fontSize: 44 }}>
          {fmt(s.media)}
        </span>
        <span className="muted">SUS medio</span>
      </div>
      <div className="muted num small">
        DE {fmt(s.de)} · mediana {fmt(s.mediana)} · n = {s.n} · {fmt(s.pct_sobre_68, 0)}% sobre {SUS_REFERENCIA}
      </div>
    </section>
  );
}
