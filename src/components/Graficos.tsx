"use client";

// Gráficos del panel en SVG propio, portados de vbars/hbars/legend del prototipo v2.
// Las barras verticales miden su contenedor: el texto conserva su tamaño en 360 px
// y, si las etiquetas no caben, se muestra una de cada n.
import { useEffect, useRef, useState } from "react";

export type Serie = { nombre: string; color: string };

export function Leyenda({ series }: { series: Serie[] }) {
  return (
    <div className="legend-row">
      {series.map((s) => (
        <span key={s.nombre}>
          <i className="sw" style={{ background: s.color }} />
          {s.nombre}
        </span>
      ))}
    </div>
  );
}

/** Máximo "redondo" para el eje (1, 2, 2.5, 5 o 10 × 10ⁿ). */
export function maxRedondo(m: number) {
  if (m <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  const n = m / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Barra con las esquinas de arriba redondeadas. */
function barra(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function useAncho<T extends HTMLElement>(inicial: number) {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho] as const;
}

const ANCHO_LETRA = 6.6; // px aproximados por carácter a 11.5 px

/**
 * Barras verticales agrupadas. `valores[j][i]` es el valor de la serie j en la categoría i.
 * Con `entero`, el eje usa solo números enteros (conteos).
 */
export function BarrasV({
  categorias,
  cortas,
  series,
  valores,
  etiqueta,
  alto = 230,
  entero = false,
  texto = (v) => String(v),
}: {
  categorias: string[];
  /** Etiquetas más cortas para cuando no caben las normales. */
  cortas?: string[];
  series: Serie[];
  valores: number[][];
  etiqueta: string;
  alto?: number;
  entero?: boolean;
  texto?: (v: number) => string;
}) {
  const [ref, W] = useAncho<HTMLDivElement>(640);
  const H = alto, L = 34, R = 8, T = 14, B = 34;
  const mayor = Math.max(1, ...valores.flat());
  const max = entero ? Math.max(4, Math.ceil(mayor / 4) * 4) : maxRedondo(mayor);
  const n = Math.max(1, categorias.length);
  const cw = (W - L - R) / n;
  const k = series.length;
  const gap = 2;
  const bw = Math.max(3, Math.min(22, (cw * 0.72 - gap * (k - 1)) / k));
  const ph = H - T - B;

  // Etiquetas: las normales si caben; si no, las cortas; si tampoco, una de cada `paso`.
  const largo = (xs: string[]) => Math.max(...xs.map((x) => x.length)) * ANCHO_LETRA + 8;
  const usar = cortas && largo(categorias) > cw ? cortas : categorias;
  const paso = Math.max(1, Math.ceil(largo(usar) / cw));

  return (
    <div ref={ref} style={{ width: "100%", minWidth: 0 }}>
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={etiqueta}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (max * i) / 4;
          const y = T + ph - (ph * i) / 4;
          return (
            <g key={i}>
              <line className="gl" x1={L} x2={W - R} y1={y} y2={y} />
              <text x={L - 6} y={y + 4} textAnchor="end">
                {Math.round(v * 10) / 10}
              </text>
            </g>
          );
        })}
        <line className="ax" x1={L} x2={W - R} y1={T + ph} y2={T + ph} />
        {categorias.map((c, i) => {
          const gx = L + i * cw + (cw - (bw * k + gap * (k - 1))) / 2;
          return (
            <g key={c}>
              {series.map((s, j) => {
                const v = valores[j]?.[i] ?? 0;
                const h = (ph * v) / max;
                const x = gx + j * (bw + gap);
                return (
                  <g key={s.nombre}>
                    <title>{`${s.nombre} · ${c}: ${texto(v)}`}</title>
                    {h > 0 && <path d={barra(x, T + ph - h, bw, h, 3)} style={{ fill: s.color }} />}
                    <rect x={x - 1} y={T} width={bw + 2} height={ph} fill="transparent" />
                  </g>
                );
              })}
              {i % paso === 0 && (
                <text x={L + i * cw + cw / 2} y={H - B + 18} textAnchor="middle">
                  {usar[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export type FilaH = { etiqueta: string; valores: number[]; textos?: string[] };

/** Barras horizontales agrupadas (HTML, como hbars del prototipo). */
export function BarrasH({
  filas,
  series,
  max,
  texto = (v) => String(v),
}: {
  filas: FilaH[];
  series: Serie[];
  max?: number;
  texto?: (v: number) => string;
}) {
  const tope = max ?? maxRedondo(Math.max(1, ...filas.flatMap((f) => f.valores)));
  return (
    <div className="hb">
      {filas.map((f) => (
        <div key={f.etiqueta} style={{ display: "contents" }}>
          <span className="lab" title={f.etiqueta}>
            {f.etiqueta}
          </span>
          <div className="bars">
            {series.map((s, j) => {
              const v = f.valores[j] ?? 0;
              const t = f.textos?.[j] ?? texto(v);
              return (
                <div key={s.nombre} className="tr" title={`${s.nombre} · ${f.etiqueta}: ${t}`}>
                  <span className="b" style={{ width: `${Math.max(0.5, (v / tope) * 82)}%`, background: s.color }} />
                  <span className="val">{t}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
