"use client";

// Pestaña Reporte estadístico (HU14) y descarga del CSV (HU15), según A.reporte del prototipo v2.
import type { ReactNode } from "react";
import { DIMENSION_INFO } from "@/lib/perfil";
import { GRUPOS, GRUPO_INFO, filtrosAQuery, type Filtros, type Grupo } from "@/lib/panel-resultados";
import {
  ALFA,
  MINIMO_POR_GRUPO,
  NOMBRE_PRUEBA,
  formatoP,
  type Descriptivos,
  type PruebaIndicada,
  type RespuestaReporte,
} from "@/lib/panel-estadistica";
import type { ResultadoSW } from "@/lib/estadistica";
import { BarraFiltros, Estado, fmt, useDatos } from "./comun";

const conP = (p: number) => (p < 0.001 ? "p < .001" : `p = ${formatoP(p)}`);

export default function PestanaReporte({ filtros, onFiltros }: { filtros: Filtros; onFiltros: (f: Filtros) => void }) {
  // El reporte compara los dos grupos: el filtro de grupo no se envía (se conserva para las otras pestañas).
  const qs = filtrosAQuery({ ...filtros, grupo: undefined });
  const { datos: r, error, cargando } = useDatos<RespuestaReporte>(`/api/panel/reporte${qs ? `?${qs}` : ""}`);
  const csv = `/api/panel/exportar?${new URLSearchParams([["formato", "csv"], ...new URLSearchParams(qs)])}`;

  return (
    <>
      <BarraFiltros filtros={filtros} onCambio={onFiltros} n={cargando ? null : (r?.filas_csv ?? null)} sinGrupo />
      <div aria-live="polite">{error && <p className="chip chip-bad">{error}</p>}</div>
      {!r ? (
        <Estado cargando={cargando} vacio />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, opacity: cargando ? 0.6 : 1 }} aria-busy={cargando}>
          <Sus r={r} />
          <Vocacional r={r} />
          <section className="panel" aria-labelledby="t-exportar">
            <div>
              <h2 id="t-exportar">Exportar</h2>
              <div className="sub">
                Una fila por evaluación válida con los filtros actuales, para SPSS, R o Excel (UTF-8, separador coma)
              </div>
            </div>
            <div className="actions">
              {r.filas_csv > 0 ? (
                <a className="btn btn-primary btn-sm" href={csv} download>
                  Descargar CSV ({r.filas_csv} {r.filas_csv === 1 ? "fila" : "filas"})
                </a>
              ) : (
                <span className="muted small">No hay evaluaciones válidas para exportar con estos filtros.</span>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// 1 · Usabilidad (SUS)
// ---------------------------------------------------------------------

function FilaDescriptivos({ g, d }: { g: Grupo; d: Descriptivos }) {
  return (
    <tr>
      <td>
        <i className="sw" style={{ background: GRUPO_INFO[g].color }} />
        {GRUPO_INFO[g].nombre}
      </td>
      <td className="r num">{d.n}</td>
      {d.n < 2 ? (
        <td colSpan={6} className="muted">
          Datos insuficientes
        </td>
      ) : (
        <>
          <td className="r num">{fmt(d.media, 2)}</td>
          <td className="r num">{fmt(d.de, 2)}</td>
          <td className="r num">{fmt(d.mediana)}</td>
          <td className="r num">{fmt(d.min)}</td>
          <td className="r num">{fmt(d.max)}</td>
          <td className="r num">{d.ic95 ? `[${fmt(d.ic95[0])}; ${fmt(d.ic95[1])}]` : "—"}</td>
        </>
      )}
    </tr>
  );
}

function ChipNormal({ sw }: { sw: ResultadoSW | null }) {
  if (!sw) return <span className="chip chip-mute">No calculable</span>;
  return sw.p > ALFA ? <span className="chip chip-good">Normal</span> : <span className="chip chip-warn">No normal</span>;
}

function Sus({ r }: { r: RespuestaReporte }) {
  const p = r.pruebas;
  const fila = (k: PruebaIndicada, celdas: ReactNode) => (
    <tr className={p?.indicada === k ? "hl" : undefined}>
      <td>
        {NOMBRE_PRUEBA[k]} {p?.indicada === k && <span className="chip chip-brand">Indicada</span>}
      </td>
      {celdas}
    </tr>
  );
  return (
    <section className="panel" aria-labelledby="t-r-sus">
      <div>
        <h2 id="t-r-sus">1 · Usabilidad percibida (SUS)</h2>
        <div className="sub">H1: μPre ≠ μUni · H0: μPre = μUni · α = .05 · prueba bilateral</div>
      </div>
      <div className="tbl-wrap">
        <table>
          <caption className="sr">Descriptivos del SUS por grupo</caption>
          <thead>
            <tr>
              <th>Grupo</th>
              <th className="r">n</th>
              <th className="r">Media</th>
              <th className="r">DE</th>
              <th className="r">Mediana</th>
              <th className="r">Mín</th>
              <th className="r">Máx</th>
              <th className="r">IC 95 % media</th>
            </tr>
          </thead>
          <tbody>
            {GRUPOS.map((g) => (
              <FilaDescriptivos key={g} g={g} d={r.descriptivos[g]} />
            ))}
          </tbody>
        </table>
      </div>

      {!p ? (
        <p className="muted">
          Se necesitan al menos {MINIMO_POR_GRUPO} evaluaciones válidas con SUS en cada grupo para las pruebas (ahora: Pre{" "}
          {r.descriptivos.pre.n}, Uni {r.descriptivos.uni.n}).
        </p>
      ) : (
        <>
          <div className="cols">
            <div className="tbl-wrap">
              <table>
                <caption className="sr">Supuestos</caption>
                <thead>
                  <tr>
                    <th>Supuesto</th>
                    <th>Grupo</th>
                    <th className="r">Estadístico</th>
                    <th className="r">p</th>
                    <th>Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {GRUPOS.map((g) => (
                    <tr key={g}>
                      <td>Shapiro-Wilk</td>
                      <td>{GRUPO_INFO[g].corto}</td>
                      <td className="r num">{p.shapiro[g] ? `W = ${fmt(p.shapiro[g]!.W, 3)}` : "—"}</td>
                      <td className="r num">{formatoP(p.shapiro[g]?.p)}</td>
                      <td>
                        <ChipNormal sw={p.shapiro[g]} />
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>Levene</td>
                    <td>Ambos</td>
                    <td className="r num">
                      F(1, {p.levene.gl2}) = {fmt(p.levene.F, 3)}
                    </td>
                    <td className="r num">{formatoP(p.levene.p)}</td>
                    <td>
                      {p.varianzas_iguales ? (
                        <span className="chip chip-good">Varianzas iguales</span>
                      ) : (
                        <span className="chip chip-warn">Varianzas distintas</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="tbl-wrap">
              <table>
                <caption className="sr">Pruebas de comparación</caption>
                <thead>
                  <tr>
                    <th>Prueba</th>
                    <th className="r">Estadístico</th>
                    <th className="r">gl</th>
                    <th className="r">p</th>
                    <th className="r">Efecto</th>
                  </tr>
                </thead>
                <tbody>
                  {fila(
                    "student",
                    <>
                      <td className="r num">t = {fmt(p.student.t, 3)}</td>
                      <td className="r num">{p.student.gl}</td>
                      <td className="r num">{formatoP(p.student.p)}</td>
                      <td className="r num">d = {fmt(p.d, 2)}</td>
                    </>,
                  )}
                  {fila(
                    "welch",
                    <>
                      <td className="r num">t = {fmt(p.welch.t, 3)}</td>
                      <td className="r num">{fmt(p.welch.gl)}</td>
                      <td className="r num">{formatoP(p.welch.p)}</td>
                      <td className="r num">d = {fmt(p.d, 2)}</td>
                    </>,
                  )}
                  {fila(
                    "mw",
                    <>
                      <td className="r num">U = {fmt(p.mw.Umin, 1)}</td>
                      <td className="r num">—</td>
                      <td className="r num">{formatoP(p.mw.p)}</td>
                      <td className="r num">r = {fmt(p.mw.r, 2)}</td>
                    </>,
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="callout">
            <span className={`chip ${p.rechaza_h0 ? "chip-good" : "chip-mute"}`} style={{ flex: "0 0 auto" }}>
              {p.rechaza_h0 ? "Se rechaza H0" : "No se rechaza H0"}
            </span>
            <div>
              <b>{p.rechaza_h0 ? "Hay diferencia significativa" : "No hay diferencia significativa"}</b> en la usabilidad
              percibida entre preuniversitarios (x̄ = {fmt(r.descriptivos.pre.media)}) y universitarios (x̄ ={" "}
              {fmt(r.descriptivos.uni.media)}): {NOMBRE_PRUEBA[p.indicada]}, {conP(p.p)}, α = .05, bilateral. Tamaño del
              efecto {p.efecto.etiqueta} ({p.efecto.tipo} = {fmt(p.efecto.valor, 2)}).
              <div className="muted small" style={{ marginTop: 6 }}>
                Regla: si ambos grupos son normales (Shapiro-Wilk p &gt; .05) se usa t de Student cuando Levene p &gt; .05 y,
                si no, t de Welch; si alguno no es normal, U de Mann-Whitney.
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// 2 · Resultados vocacionales
// ---------------------------------------------------------------------

function Vocacional({ r }: { r: RespuestaReporte }) {
  const pct = (n: number, g: Grupo) => (r.n_familias[g] ? `${fmt((n / r.n_familias[g]) * 100, 0)}%` : "—");
  const chi = r.chi;
  return (
    <section className="panel" aria-labelledby="t-r-voc">
      <div>
        <h2 id="t-r-voc">2 · Resultados vocacionales por grupo</h2>
        <div className="sub">Familia con mejor afinidad (perfil final) · prueba de independencia χ²</div>
      </div>
      <div className="tbl-wrap">
        <table>
          <caption className="sr">Familia top 1 por grupo</caption>
          <thead>
            <tr>
              <th>Familia</th>
              <th className="r">Pre (n)</th>
              <th className="r">Pre %</th>
              <th className="r">Uni (n)</th>
              <th className="r">Uni %</th>
              <th className="r">Total</th>
            </tr>
          </thead>
          <tbody>
            {r.familias.map((f) => (
              <tr key={f.id}>
                <td>{f.nombre}</td>
                <td className="r num">{f.n.pre}</td>
                <td className="r num">{pct(f.n.pre, "pre")}</td>
                <td className="r num">{f.n.uni}</td>
                <td className="r num">{pct(f.n.uni, "uni")}</td>
                <td className="r num">{f.n.pre + f.n.uni}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {chi && Number.isFinite(chi.p) ? (
        <div className="callout">
          <span className={`chip ${chi.p < ALFA ? "chip-good" : "chip-mute"}`} style={{ flex: "0 0 auto" }}>
            {chi.p < ALFA ? "Asociación" : "Sin asociación"}
          </span>
          <div>
            χ²({chi.gl}) = {fmt(chi.chi2, 2)}, {conP(chi.p)}.{" "}
            {chi.p < ALFA
              ? "La familia con mejor afinidad depende del grupo."
              : "No hay evidencia de que la familia con mejor afinidad dependa del grupo."}
            {chi.pctBajo > 0.2 && (
              <div
                className="small"
                role="note"
                style={{ marginTop: 8, padding: "8px 10px", borderRadius: "var(--r-sm)", background: "var(--warn-bg)", color: "var(--warn)", fontWeight: 700 }}
              >
                {fmt(chi.pctBajo * 100, 0)}% de las celdas ({chi.celdasBajas} de {chi.celdas}) tienen frecuencia esperada menor a
                5: el χ² no es fiable. Agrupa familias o usa la prueba exacta de Fisher antes de reportarlo.
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="muted">
          Se necesitan al menos {MINIMO_POR_GRUPO} evaluaciones válidas por grupo (y más de una familia representada) para
          el χ².
        </p>
      )}

      <div className="tbl-wrap">
        <table>
          <caption className="sr">Diferencias por dimensión RIASEC</caption>
          <thead>
            <tr>
              <th>Dimensión (perfil final)</th>
              <th className="r">Pre x̄</th>
              <th className="r">Uni x̄</th>
              <th className="r">Diferencia</th>
              <th className="r">t (Welch)</th>
              <th className="r">p</th>
            </tr>
          </thead>
          <tbody>
            {r.dimensiones.map((d) => (
              <tr key={d.dimension} className={d.welch && d.welch.p < ALFA ? "hl" : undefined}>
                <td>
                  {d.dimension} · {DIMENSION_INFO[d.dimension].nombre}
                </td>
                <td className="r num">{fmt(d.media.pre)}</td>
                <td className="r num">{fmt(d.media.uni)}</td>
                <td className="r num">{d.diferencia === null ? "—" : `${d.diferencia > 0 ? "+" : ""}${fmt(d.diferencia)}`}</td>
                <td className="r num">{d.welch ? fmt(d.welch.t, 2) : "—"}</td>
                <td className="r num">{formatoP(d.welch?.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Filas resaltadas: diferencia significativa (Welch, p &lt; .05, sin corregir por comparaciones múltiples).</p>
    </section>
  );
}
