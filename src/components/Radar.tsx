export const DIMS = ["R", "I", "A", "S", "E", "C"] as const;
export type Dim = (typeof DIMS)[number];
export type Perfil = Record<Dim, number>;

/** Puntos del hexágono para una escala f(k) entre 0 y 1. */
function puntos(f: (k: Dim) => number) {
  return DIMS.map((k, i) => {
    const a = ((-90 + i * 60) * Math.PI) / 180;
    const r = f(k) * 92;
    return `${(130 + r * Math.cos(a)).toFixed(1)},${(130 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

/**
 * Gráfico radial RIASEC (valores 0–100), portado de radarSVG del prototipo.
 * `base` (opcional) se dibuja punteado, p. ej. el resultado del test.
 */
export default function Radar({
  valores,
  base,
  max = 250,
}: {
  valores: Perfil;
  base?: Perfil;
  max?: number;
}) {
  return (
    <svg
      className="viz"
      viewBox="0 0 260 260"
      style={{ maxWidth: max }}
      role="img"
      aria-label="Gráfico radial de las seis dimensiones RIASEC"
    >
      <polygon points={puntos(() => 1)} style={{ fill: "var(--surface-2)", stroke: "var(--line)" }} />
      <polygon points={puntos(() => 0.66)} style={{ fill: "none", stroke: "var(--line)" }} />
      <polygon points={puntos(() => 0.33)} style={{ fill: "none", stroke: "var(--line)" }} />
      {base && (
        <polygon
          points={puntos((k) => base[k] / 100)}
          style={{ fill: "none", stroke: "var(--ink-3)", strokeWidth: 1.5, strokeDasharray: "4 4" }}
        />
      )}
      <polygon
        points={puntos((k) => valores[k] / 100)}
        style={{ fill: "var(--brand)", fillOpacity: 0.18, stroke: "var(--brand)", strokeWidth: 2.2 }}
      />
      {DIMS.map((k, i) => {
        const a = ((-90 + i * 60) * Math.PI) / 180;
        return (
          <text
            key={k}
            className="lbl"
            x={(130 + 112 * Math.cos(a)).toFixed(1)}
            y={(130 + 112 * Math.sin(a)).toFixed(1)}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {k}
          </text>
        );
      })}
    </svg>
  );
}
