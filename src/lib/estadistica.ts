// Estadística del panel (HU14). Funciones puras, portadas del bloque ST del
// prototipo v2. Sin imports: los tests (tests/estadistica.test.mjs) cargan este
// archivo directamente con Node. Los valores se comparan contra scipy.

// ---------------------------------------------------------------------
// Descriptivos
// ---------------------------------------------------------------------

const ordenar = (a: number[]) => [...a].sort((x, y) => x - y);
const suma = (a: number[]) => a.reduce((s, x) => s + x, 0);

export function media(a: number[]) {
  return a.length ? suma(a) / a.length : NaN;
}

/** Desviación estándar muestral (n − 1). */
export function de(a: number[]) {
  if (a.length < 2) return NaN;
  const m = media(a);
  return Math.sqrt(suma(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}

/** Cuantil con interpolación lineal (tipo 7, igual que numpy.percentile). */
export function cuantil(a: number[], p: number) {
  if (!a.length) return NaN;
  const s = ordenar(a);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

export const mediana = (a: number[]) => cuantil(a, 0.5);
export const cuartiles = (a: number[]) => ({ q1: cuantil(a, 0.25), q2: cuantil(a, 0.5), q3: cuantil(a, 0.75) });

// ---------------------------------------------------------------------
// Distribuciones
// ---------------------------------------------------------------------

/** log Γ(z), aproximación de Lanczos (g = 7). */
function lgamma(z: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Fracción continua de la beta incompleta (Numerical Recipes). */
function betacf(a: number, b: number, x: number) {
  const FP = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FP) d = FP;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c;
    if (Math.abs(c) < FP) c = FP;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c;
    if (Math.abs(c) < FP) c = FP;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return h;
}

/** Beta incompleta regularizada I_x(a, b). */
function ibeta(x: number, a: number, b: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Gamma incompleta regularizada inferior P(a, x). */
function gammaP(a: number, x: number) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Φ(z) con erfc de Numerical Recipes (error relativo < 1.2e-7). */
export function normalCdf(z: number) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * x);
  const erfc =
    t *
    Math.exp(
      -x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 +
        t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return z >= 0 ? 1 - erfc / 2 : erfc / 2;
}

/** Φ⁻¹(p), algoritmo de Acklam. */
export function normalInv(p: number) {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** p bilateral de la t de Student. */
const tP2 = (t: number, gl: number) => ibeta(gl / (gl + t * t), gl / 2, 0.5);
const tCdf = (t: number, gl: number) => {
  const p = 0.5 * tP2(t, gl);
  return t >= 0 ? 1 - p : p;
};
/** Cuantil de la t (bisección). */
function tInv(p: number, gl: number) {
  let lo = -1000, hi = 1000;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (tCdf(m, gl) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
/** p de cola superior de la F. */
const fP = (f: number, d1: number, d2: number) => 1 - ibeta((d1 * f) / (d1 * f + d2), d1 / 2, d2 / 2);
/** p de cola superior de la χ². */
const chiP = (x: number, gl: number) => 1 - gammaP(gl / 2, x / 2);

// ---------------------------------------------------------------------
// Intervalo de confianza
// ---------------------------------------------------------------------

/** IC 95 % de la media con la t de Student (n − 1 gl). */
export function ic95(a: number[]): [number, number] {
  if (a.length < 2) return [NaN, NaN];
  const m = media(a);
  const h = (tInv(0.975, a.length - 1) * de(a)) / Math.sqrt(a.length);
  return [m - h, m + h];
}

// ---------------------------------------------------------------------
// Supuestos
// ---------------------------------------------------------------------

export type ResultadoSW = { W: number; p: number };

/**
 * Shapiro-Wilk con la aproximación de Royston (1992, 1995; algoritmo AS R94, el
 * mismo de scipy.stats.shapiro). n entre 4 y 5000; null si no aplica o si todos
 * los valores son iguales.
 */
export function shapiroWilk(x: number[]): ResultadoSW | null {
  const n = x.length;
  if (n < 4 || n > 5000) return null;
  const s = ordenar(x);
  const mu = media(s);
  const ss = suma(s.map((v) => (v - mu) ** 2));
  if (ss === 0) return null;
  const m: number[] = [];
  for (let i = 1; i <= n; i++) m.push(normalInv((i - 0.375) / (n + 0.25)));
  const mm = suma(m.map((v) => v * v));
  const u = 1 / Math.sqrt(n);
  const a = new Array<number>(n);
  const an = m[n - 1] / Math.sqrt(mm) + 0.221157 * u - 0.147981 * u ** 2 - 2.07119 * u ** 3 + 4.434685 * u ** 4 - 2.706056 * u ** 5;
  if (n > 5) {
    const an1 = m[n - 2] / Math.sqrt(mm) + 0.042981 * u - 0.293762 * u ** 2 - 1.752461 * u ** 3 + 5.682633 * u ** 4 - 3.582633 * u ** 5;
    const phi = (mm - 2 * m[n - 1] ** 2 - 2 * m[n - 2] ** 2) / (1 - 2 * an ** 2 - 2 * an1 ** 2);
    for (let i = 2; i < n - 2; i++) a[i] = m[i] / Math.sqrt(phi);
    a[0] = -an;
    a[1] = -an1;
    a[n - 2] = an1;
    a[n - 1] = an;
  } else {
    const phi = (mm - 2 * m[n - 1] ** 2) / (1 - 2 * an ** 2);
    for (let i = 1; i < n - 1; i++) a[i] = m[i] / Math.sqrt(phi);
    a[0] = -an;
    a[n - 1] = an;
  }
  let num = 0;
  for (let i = 0; i < n; i++) num += a[i] * s[i];
  const W = Math.min(1, (num * num) / ss);
  let z: number;
  if (n >= 12) {
    const ln = Math.log(n);
    const mu2 = 0.0038915 * ln ** 3 - 0.083751 * ln ** 2 - 0.31082 * ln - 1.5861;
    const sg = Math.exp(0.0030302 * ln ** 2 - 0.082676 * ln - 0.4803);
    z = (Math.log(1 - W) - mu2) / sg;
  } else {
    const g = 0.459 * n - 2.273;
    const mu2 = -0.0006714 * n ** 3 + 0.025054 * n ** 2 - 0.39978 * n + 0.544;
    const sg = Math.exp(-0.0020322 * n ** 3 + 0.062767 * n ** 2 - 0.77857 * n + 1.3822);
    z = (-Math.log(g - Math.log(1 - W)) - mu2) / sg;
  }
  return { W, p: 1 - normalCdf(z) };
}

export type ResultadoLevene = { F: number; gl1: number; gl2: number; p: number };

/** Levene clásico, centrado en la media (como SPSS; scipy: levene(..., center='mean')). */
export function levene(g1: number[], g2: number[]): ResultadoLevene {
  const z1 = g1.map((v) => Math.abs(v - media(g1)));
  const z2 = g2.map((v) => Math.abs(v - media(g2)));
  const todos = [...z1, ...z2];
  const zb = media(todos);
  const N = todos.length;
  const entre = g1.length * (media(z1) - zb) ** 2 + g2.length * (media(z2) - zb) ** 2;
  const dentro = suma(z1.map((v) => (v - media(z1)) ** 2)) + suma(z2.map((v) => (v - media(z2)) ** 2));
  const F = ((N - 2) * entre) / dentro;
  return { F, gl1: 1, gl2: N - 2, p: fP(F, 1, N - 2) };
}

// ---------------------------------------------------------------------
// Comparación de dos grupos
// ---------------------------------------------------------------------

export type ResultadoT = { t: number; gl: number; p: number };

/** t de Student para muestras independientes (varianzas iguales). */
export function tStudent(g1: number[], g2: number[]): ResultadoT {
  const n1 = g1.length, n2 = g2.length;
  const gl = n1 + n2 - 2;
  const sp = Math.sqrt(((n1 - 1) * de(g1) ** 2 + (n2 - 1) * de(g2) ** 2) / gl);
  const t = (media(g1) - media(g2)) / (sp * Math.sqrt(1 / n1 + 1 / n2));
  return { t, gl, p: tP2(t, gl) };
}

/** t de Welch (varianzas distintas), gl de Welch-Satterthwaite. */
export function tWelch(g1: number[], g2: number[]): ResultadoT {
  const n1 = g1.length, n2 = g2.length;
  const v1 = de(g1) ** 2 / n1, v2 = de(g2) ** 2 / n2;
  const t = (media(g1) - media(g2)) / Math.sqrt(v1 + v2);
  const gl = (v1 + v2) ** 2 / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1));
  return { t, gl, p: tP2(t, gl) };
}

/** d de Cohen con la DE combinada. */
export function dCohen(g1: number[], g2: number[]) {
  const n1 = g1.length, n2 = g2.length;
  const sp = Math.sqrt(((n1 - 1) * de(g1) ** 2 + (n2 - 1) * de(g2) ** 2) / (n1 + n2 - 2));
  return (media(g1) - media(g2)) / sp;
}

/** r de efecto = |z| / √N. */
export const rEfecto = (z: number, N: number) => Math.abs(z) / Math.sqrt(N);

export type ResultadoMW = { U: number; Umin: number; z: number; p: number; r: number };

/**
 * U de Mann-Whitney, aproximación normal con corrección por empates y por
 * continuidad (scipy: mannwhitneyu(..., method='asymptotic', use_continuity=True)).
 * U es el del primer grupo; Umin = min(U, n1·n2 − U).
 */
export function mannWhitney(g1: number[], g2: number[]): ResultadoMW {
  const todos = [...g1.map((v) => ({ v, g: 1, r: 0 })), ...g2.map((v) => ({ v, g: 2, r: 0 }))].sort((a, b) => a.v - b.v);
  const N = todos.length;
  let empates = 0;
  for (let i = 0; i < N; ) {
    let j = i;
    while (j + 1 < N && todos[j + 1].v === todos[i].v) j++;
    const rango = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) todos[k].r = rango;
    const t = j - i + 1;
    empates += t ** 3 - t;
    i = j + 1;
  }
  const n1 = g1.length, n2 = g2.length;
  const R1 = suma(todos.filter((o) => o.g === 1).map((o) => o.r));
  const U = R1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const sg = Math.sqrt(((n1 * n2) / 12) * (N + 1 - empates / (N * (N - 1))));
  const dif = U - mu;
  const z = sg > 0 ? (dif - Math.sign(dif) * 0.5) / sg : 0;
  return { U, Umin: Math.min(U, n1 * n2 - U), z, p: Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))), r: rEfecto(z, N) };
}

// ---------------------------------------------------------------------
// Independencia
// ---------------------------------------------------------------------

export type ResultadoChi = { chi2: number; gl: number; p: number; celdas: number; celdasBajas: number; pctBajo: number };

/**
 * χ² de independencia (sin corrección de Yates) sobre una tabla filas × columnas.
 * Quita las filas y columnas vacías. pctBajo = proporción (0–1) de celdas con
 * frecuencia esperada < 5.
 */
export function chiCuadrado(tabla: number[][]): ResultadoChi {
  let filas = tabla.filter((f) => suma(f) > 0);
  const nc = filas[0]?.length ?? 0;
  const colsUsadas = Array.from({ length: nc }, (_, j) => j).filter((j) => filas.some((f) => f[j] > 0));
  filas = filas.map((f) => colsUsadas.map((j) => f[j]));
  const totCol = colsUsadas.map((_, j) => suma(filas.map((f) => f[j])));
  const N = suma(totCol);
  let chi2 = 0, bajas = 0, celdas = 0;
  for (const f of filas) {
    const tf = suma(f);
    f.forEach((o, j) => {
      const e = (tf * totCol[j]) / N;
      chi2 += (o - e) ** 2 / e;
      celdas++;
      if (e < 5) bajas++;
    });
  }
  const gl = (filas.length - 1) * (colsUsadas.length - 1);
  return { chi2, gl, p: gl > 0 ? chiP(chi2, gl) : NaN, celdas, celdasBajas: bajas, pctBajo: celdas ? bajas / celdas : 0 };
}
