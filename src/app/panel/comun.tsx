"use client";

// Piezas compartidas por las pestañas del panel (HU13 y HU14).
import { useEffect, useRef, useState } from "react";
import type { Serie } from "@/components/Graficos";
import { mensaje, pedir } from "@/lib/pedir";
import { FILTRO_EDAD, GRUPO_INFO, type Filtros, type Grupo } from "@/lib/panel-resultados";

export const SERIES: Record<Grupo, Serie> = {
  pre: { nombre: GRUPO_INFO.pre.nombre, color: GRUPO_INFO.pre.color },
  uni: { nombre: GRUPO_INFO.uni.nombre, color: GRUPO_INFO.uni.color },
};

export const fmt = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : x.toFixed(d));
export const fmtPct = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${fmt(x, 0)}%`);

/** Carga una ruta del panel; vuelve a pedir cuando cambia la URL y descarta respuestas viejas. */
export function useDatos<T>(url: string) {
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

export function Estado({ cargando, error, vacio }: { cargando: boolean; error?: string; vacio: boolean }) {
  if (error) return <p className="chip chip-bad">{error}</p>;
  if (cargando && vacio) return <p className="muted">Cargando…</p>;
  return null;
}

export function Kpi({ etiqueta, valor, titulo }: { etiqueta: string; valor: string; titulo?: string }) {
  return (
    <div className="kpi" title={titulo}>
      <span className="l">{etiqueta}</span>
      <span className="v num">{valor}</span>
    </div>
  );
}

export function BarraFiltros({
  filtros,
  onCambio,
  n,
  sinGrupo = false,
}: {
  filtros: Filtros;
  onCambio: (f: Filtros) => void;
  n: number | null;
  /** El reporte compara los dos grupos: no muestra el filtro de grupo. */
  sinGrupo?: boolean;
}) {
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
      {!sinGrupo &&
        sel("grupo", "fl-g", "Grupo", [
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
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => onCambio(sinGrupo && filtros.grupo ? { grupo: filtros.grupo } : {})}
      >
        Limpiar
      </button>
      <span className="muted num small" style={{ marginLeft: "auto", alignSelf: "center" }} aria-live="polite">
        {n === null ? "Cargando…" : `${n} ${n === 1 ? "evaluación válida" : "evaluaciones válidas"}`}
      </span>
    </div>
  );
}
