// Tests de src/lib/estadistica.ts (HU14) con el runner de Node: npm test
//
// Los valores de referencia salen de tests/estadistica-referencias.py
// (scipy 1.16.0, numpy 2.5.1). Al lado de cada uno está la llamada de origen.
// Tolerancia: 0.001 en estadísticos y 0.005 en p.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chiCuadrado,
  cuartiles,
  dCohen,
  de,
  ic95,
  levene,
  mannWhitney,
  media,
  mediana,
  shapiroWilk,
  tStudent,
  tWelch,
} from "../src/lib/estadistica.ts";

const TOL = 0.001;
const TOL_P = 0.005;
const cerca = (real, esperado, tol, que) =>
  assert.ok(Math.abs(real - esperado) <= tol, `${que}: ${real} ≠ ${esperado} (tolerancia ${tol})`);

// Mismos conjuntos que en estadistica-referencias.py
const A = [72.5, 85, 67.5, 90, 77.5, 62.5, 80, 85, 70, 95, 57.5, 75];
const B = [65, 70, 52.5, 80, 60, 67.5, 72.5, 55, 62.5, 77.5, 50, 70, 65, 85, 47.5];
const C = [10, 12, 11, 13, 12, 14, 11, 15, 13, 40, 12, 55, 11, 13, 70, 12, 14, 11, 12, 90];
const D = [2.1, 3.4, 1.9, 5.6, 2.8];
const T1 = [[4, 4], [5, 2], [0, 0], [1, 4], [4, 2], [4, 4], [5, 2], [2, 2]];
const T2 = [[12, 5], [7, 9], [3, 11]];

test("descriptivos e IC 95 %", () => {
  // np.mean, np.std(ddof=1), np.median, np.percentile(25/75),
  // stats.t.interval(0.95, n-1, loc=media, scale=stats.sem(x))
  const ref = {
    A: { media: 76.458333, de: 11.203608, mediana: 76.25, q1: 69.375, q3: 85.0, ic: [69.339900, 83.576766] },
    B: { media: 65.333333, de: 11.054519, mediana: 65.0, q1: 57.5, q3: 71.25, ic: [59.211545, 71.455122] },
    D: { media: 3.16, de: 1.487616, mediana: 2.8, q1: 2.1, q3: 3.4, ic: [1.312881, 5.007119] },
  };
  for (const [nombre, x] of Object.entries({ A, B, D })) {
    const r = ref[nombre];
    cerca(media(x), r.media, TOL, `media ${nombre}`);
    cerca(de(x), r.de, TOL, `DE ${nombre}`);
    cerca(mediana(x), r.mediana, TOL, `mediana ${nombre}`);
    const q = cuartiles(x);
    cerca(q.q1, r.q1, TOL, `Q1 ${nombre}`);
    cerca(q.q3, r.q3, TOL, `Q3 ${nombre}`);
    const [lo, hi] = ic95(x);
    cerca(lo, r.ic[0], TOL, `IC inf ${nombre}`);
    cerca(hi, r.ic[1], TOL, `IC sup ${nombre}`);
  }
});

test("Shapiro-Wilk (Royston)", () => {
  // stats.shapiro(x) → (statistic, pvalue)
  const ref = {
    A: [0.987812, 0.999035],
    B: [0.976600, 0.940980],
    C: [0.575470, 1.6575e-6], // no normal
    D: [0.868635, 0.260941], // n = 5, rama n ≤ 11
  };
  for (const [nombre, x] of Object.entries({ A, B, C, D })) {
    const r = shapiroWilk(x);
    assert.ok(r, `Shapiro ${nombre} no debería ser null`);
    cerca(r.W, ref[nombre][0], TOL, `W ${nombre}`);
    cerca(r.p, ref[nombre][1], TOL_P, `p ${nombre}`);
  }
  assert.equal(shapiroWilk([1, 2, 3]), null, "n < 4");
  assert.equal(shapiroWilk([5, 5, 5, 5, 5]), null, "sin variación");
});

test("Levene, Student, Welch, Mann-Whitney y efectos (A vs B)", () => {
  // stats.levene(A, B, center='mean')
  const lv = levene(A, B);
  cerca(lv.F, 0.012148, TOL, "Levene F");
  cerca(lv.p, 0.913118, TOL_P, "Levene p");
  assert.equal(lv.gl2, 25);
  // stats.ttest_ind(A, B, equal_var=True)
  const st = tStudent(A, B);
  cerca(st.t, 2.583065, TOL, "Student t");
  assert.equal(st.gl, 25);
  cerca(st.p, 0.016032, TOL_P, "Student p");
  // stats.ttest_ind(A, B, equal_var=False)
  const we = tWelch(A, B);
  cerca(we.t, 2.579070, TOL, "Welch t");
  cerca(we.gl, 23.572334, TOL, "Welch gl");
  cerca(we.p, 0.016594, TOL_P, "Welch p");
  // stats.mannwhitneyu(A, B, alternative='two-sided', use_continuity=True, method='asymptotic')
  // r = norm.isf(p/2) / sqrt(N)
  const mw = mannWhitney(A, B);
  cerca(mw.U, 136.5, TOL, "U");
  cerca(mw.Umin, 12 * 15 - 136.5, TOL, "U mínimo");
  cerca(mw.p, 0.024488, TOL_P, "Mann-Whitney p");
  cerca(mw.r, 0.432894, TOL, "r de efecto");
  // (mean(A) − mean(B)) / DE combinada, con np.var(ddof=1)
  cerca(dCohen(A, B), 1.000417, TOL, "d de Cohen");
});

test("comparación con un grupo asimétrico (A vs C)", () => {
  const lv = levene(A, C); // stats.levene(A, C, center='mean')
  cerca(lv.F, 2.614474, TOL, "Levene F");
  cerca(lv.p, 0.116361, TOL_P, "Levene p");
  const st = tStudent(A, C); // stats.ttest_ind(A, C, equal_var=True)
  cerca(st.t, 7.619159, TOL, "Student t");
  cerca(st.p, 1.6952e-8, TOL_P, "Student p");
  const we = tWelch(A, C); // stats.ttest_ind(A, C, equal_var=False)
  cerca(we.t, 8.926905, TOL, "Welch t");
  cerca(we.gl, 29.198576, TOL, "Welch gl");
  cerca(we.p, 7.6406e-10, TOL_P, "Welch p");
  const mw = mannWhitney(A, C); // stats.mannwhitneyu(..., method='asymptotic')
  cerca(mw.U, 226.0, TOL, "U");
  cerca(mw.p, 3.7730e-5, TOL_P, "Mann-Whitney p");
  cerca(mw.r, 0.728489, TOL, "r de efecto");
  cerca(dCohen(A, C), 2.782123, TOL, "d de Cohen");
});

test("χ² de independencia y celdas con esperado < 5", () => {
  // stats.chi2_contingency(T, correction=False), quitando antes las filas vacías;
  // pctBajo = (expected_freq < 5).mean()
  const r1 = chiCuadrado(T1);
  cerca(r1.chi2, 4.538571, TOL, "χ² T1");
  assert.equal(r1.gl, 6);
  cerca(r1.p, 0.604200, TOL_P, "p T1");
  cerca(r1.pctBajo, 1.0, TOL, "% celdas bajas T1");
  const r2 = chiCuadrado(T2);
  cerca(r2.chi2, 7.543024, TOL, "χ² T2");
  assert.equal(r2.gl, 2);
  cerca(r2.p, 0.023017, TOL_P, "p T2");
  cerca(r2.pctBajo, 0, TOL, "% celdas bajas T2");
});
