// Cálculos de las pestañas Usabilidad y Reporte (HU14) y el CSV de exportación (HU15).
// Trabajan sobre las evaluaciones ya leídas y filtradas (panel-resultados-servidor.ts).
import {
  chiCuadrado,
  cuartiles,
  dCohen,
  de,
  ic95,
  levene,
  mannWhitney,
  media,
  shapiroWilk,
  tStudent,
  tWelch,
} from '@/lib/estadistica';
import type { FamiliaPesos } from '@/lib/perfil';
import { codigoHolland } from '@/lib/perfil';
import { DIMENSIONES } from '@/lib/test';
import { GRUPOS, type Filtros, type Grupo } from '@/lib/panel-resultados';
import {
  ALFA,
  MINIMO_POR_GRUPO,
  SUS_REFERENCIA,
  type Descriptivos,
  type PruebaIndicada,
  type PruebasSus,
  type RespuestaReporte,
  type RespuestaUsabilidad,
  type ResumenSus,
} from '@/lib/panel-estadistica';
import { fechaLima, type EvaluacionPanel } from '@/lib/panel-resultados-servidor';

/** null en vez de NaN o ±∞ (JSON no los admite). */
const num = (x: number) => (Number.isFinite(x) ? x : null);
const porGrupo = <T>(f: (g: Grupo) => T) => Object.fromEntries(GRUPOS.map((g) => [g, f(g)])) as Record<Grupo, T>;

/** Válidas = estado 'completa'. */
const validas = (xs: EvaluacionPanel[]) => xs.filter((e) => e.estado === 'completa');

// ---------------------------------------------------------------------
// Usabilidad (SUS)
// ---------------------------------------------------------------------

function resumenSus(xs: EvaluacionPanel[]): ResumenSus {
  const con = xs.filter((e) => e.sus !== null);
  const v = con.map((e) => e.sus!);
  const q = cuartiles(v);
  const histograma = Array.from({ length: 10 }, (_, i) => v.filter((s) => Math.min(9, Math.floor(s / 10)) === i).length);
  const items = Array.from({ length: 10 }, (_, i) => {
    const r = con.flatMap((e) => (e.sus_items ? [e.sus_items[i]] : []));
    return num(media(r));
  });
  const util = xs.flatMap((e) => (e.utilidad === null ? [] : [e.utilidad]));
  return {
    n: v.length,
    puntos: con.map((e) => ({ codigo: e.codigo, sus: e.sus! })),
    media: num(media(v)),
    de: num(de(v)),
    mediana: num(q.q2),
    q1: num(q.q1),
    q3: num(q.q3),
    pct_sobre_68: v.length ? (v.filter((s) => s >= SUS_REFERENCIA).length / v.length) * 100 : null,
    histograma,
    items,
    utilidad: [1, 2, 3, 4, 5].map((k) => util.filter((u) => u === k).length),
    utilidad_media: num(media(util)),
  };
}

export function usabilidad(xs: EvaluacionPanel[], filtros: Filtros): RespuestaUsabilidad {
  const v = validas(xs);
  return { filtros, grupos: porGrupo((g) => resumenSus(v.filter((e) => e.grupo === g))) };
}

// ---------------------------------------------------------------------
// Reporte estadístico
// ---------------------------------------------------------------------

function descriptivos(a: number[]): Descriptivos {
  const q = cuartiles(a);
  const ic = ic95(a);
  return {
    n: a.length,
    media: num(media(a)),
    de: num(de(a)),
    mediana: num(q.q2),
    min: a.length ? Math.min(...a) : null,
    max: a.length ? Math.max(...a) : null,
    ic95: Number.isFinite(ic[0]) ? ic : null,
  };
}

const etiquetaD = (d: number) => (Math.abs(d) < 0.2 ? 'trivial' : Math.abs(d) < 0.5 ? 'pequeño' : Math.abs(d) < 0.8 ? 'mediano' : 'grande');
const etiquetaR = (r: number) => (r < 0.1 ? 'trivial' : r < 0.3 ? 'pequeño' : r < 0.5 ? 'mediano' : 'grande');

/**
 * Regla de decisión: ambos normales (Shapiro-Wilk p > .05) y varianzas iguales
 * (Levene p > .05) → Student; ambos normales y varianzas distintas → Welch;
 * alguno no normal (o sin variación) → Mann-Whitney.
 */
function pruebasSus(g1: number[], g2: number[]): PruebasSus {
  const shapiro = { pre: shapiroWilk(g1), uni: shapiroWilk(g2) };
  const lv = levene(g1, g2);
  const student = tStudent(g1, g2);
  const welch = tWelch(g1, g2);
  const mw = mannWhitney(g1, g2);
  const d = dCohen(g1, g2);
  const normales = !!shapiro.pre && !!shapiro.uni && shapiro.pre.p > ALFA && shapiro.uni.p > ALFA;
  const varianzas_iguales = lv.p > ALFA;
  const indicada: PruebaIndicada = !normales ? 'mw' : varianzas_iguales ? 'student' : 'welch';
  const p = { student: student.p, welch: welch.p, mw: mw.p }[indicada];
  return {
    shapiro,
    levene: lv,
    student,
    welch,
    mw,
    d,
    normales,
    varianzas_iguales,
    indicada,
    p,
    rechaza_h0: p < ALFA,
    efecto: indicada === 'mw' ? { tipo: 'r', valor: mw.r, etiqueta: etiquetaR(mw.r) } : { tipo: 'd', valor: d, etiqueta: etiquetaD(d) },
  };
}

export function reporte(xs: EvaluacionPanel[], familias: FamiliaPesos[], filtros: Filtros): RespuestaReporte {
  const v = validas(xs);
  const de_ = (g: Grupo) => v.filter((e) => e.grupo === g);
  const sus = porGrupo((g) => de_(g).flatMap((e) => (e.sus === null ? [] : [e.sus])));
  const suficiente = GRUPOS.every((g) => sus[g].length >= MINIMO_POR_GRUPO);

  const conPerfil = porGrupo((g) => de_(g).filter((e) => e.final));
  const tabla = [...familias]
    .sort((a, b) => a.orden - b.orden)
    .map((f) => ({ id: f.id, nombre: f.nombre, n: porGrupo((g) => conPerfil[g].filter((e) => e.ranking[0] === f.id).length) }));
  const perfilesSuficientes = GRUPOS.every((g) => conPerfil[g].length >= MINIMO_POR_GRUPO);

  return {
    filtros,
    suficiente,
    descriptivos: porGrupo((g) => descriptivos(sus[g])),
    pruebas: suficiente ? pruebasSus(sus.pre, sus.uni) : null,
    familias: tabla,
    n_familias: porGrupo((g) => conPerfil[g].length),
    chi: perfilesSuficientes ? chiCuadrado(tabla.map((f) => GRUPOS.map((g) => f.n[g]))) : null,
    dimensiones: DIMENSIONES.map((dim) => {
      const a = conPerfil.pre.map((e) => e.final![dim]);
      const b = conPerfil.uni.map((e) => e.final![dim]);
      const ma = num(media(a));
      const mb = num(media(b));
      const w = perfilesSuficientes ? tWelch(a, b) : null;
      return {
        dimension: dim,
        media: { pre: ma, uni: mb },
        diferencia: ma !== null && mb !== null ? ma - mb : null,
        welch: w && Number.isFinite(w.p) ? w : null,
      };
    }),
    filas_csv: v.length,
  };
}

// ---------------------------------------------------------------------
// CSV (HU15)
// ---------------------------------------------------------------------

const COLUMNAS = [
  'codigo', 'grupo', 'edad', 'grado_ciclo', 'tipo_institucion', 'orientacion_previa', 'universidad', 'carrera',
  'fecha', 'duracion_min',
  ...DIMENSIONES.map((d) => `ini_${d.toLowerCase()}`),
  ...DIMENSIONES.map((d) => `fin_${d.toLowerCase()}`),
  'perfil_final', 'codigo_holland',
  'top1_familia_id', 'top1_pct', 'top2_familia_id', 'top2_pct', 'top3_familia_id', 'top3_pct',
  'propuestas', 'propuestas_aceptadas',
  ...Array.from({ length: 10 }, (_, i) => `sus${i + 1}`),
  'sus_total', 'utilidad',
];

/** Campo CSV (RFC 4180): entre comillas si lleva coma, comillas o salto de línea. */
function celda(v: string | number | null | undefined) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Una fila por evaluación válida, ordenadas por código. fin_* es el perfil final
 * que usa el panel: el guardado o, si no hay, el calculado (perfil_final lo indica).
 * UTF-8 con BOM para que Excel lea las tildes; fin de línea CRLF.
 */
export function csv(xs: EvaluacionPanel[]) {
  const filas = validas(xs)
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map((e) => {
      const fin = e.final;
      const top = [0, 1, 2].flatMap((i) => [e.top3[i]?.id ?? null, e.top3[i]?.afinidad ?? null]);
      const duracion = e.finalizada_at ? Math.round((Date.parse(e.finalizada_at) - Date.parse(e.iniciada_at)) / 6000) / 10 : null;
      return [
        e.codigo, e.grupo, e.edad, e.grado_ciclo, e.tipo_institucion, e.orientacion_previa ? 'Sí' : 'No',
        e.universidad, e.carrera,
        e.finalizada_at ? fechaLima(e.finalizada_at) : null, duracion,
        ...DIMENSIONES.map((d) => e.inicial?.[d] ?? null),
        ...DIMENSIONES.map((d) => fin?.[d] ?? null),
        e.origen_final, fin ? codigoHolland(fin).join('') : null,
        ...top,
        e.propuestas, e.aceptadas,
        ...Array.from({ length: 10 }, (_, i) => e.sus_items?.[i] ?? null),
        e.sus, e.utilidad,
      ].map(celda).join(',');
    });
  return '﻿' + [COLUMNAS.join(','), ...filas].join('\r\n') + '\r\n';
}
