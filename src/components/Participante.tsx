"use client";

// Piezas de la pantalla del participante que antes vivían en /participar/perfil y ahora
// usa la guía (/participar/guia): código Holland, avisos, ficha de familia y el id de la
// evaluación guardado en sessionStorage.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import StepsBar from "@/components/StepsBar";
import { DIMENSION_INFO } from "@/lib/perfil";
import { CLAVE_EVALUACION } from "@/lib/registro";
import type { Dimension } from "@/lib/test";

export const Flecha = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** Letra del código Holland con su color. */
export const Letra = ({ d }: { d: Dimension }) => (
  <span className={`dl dl-${d}`} aria-hidden="true">
    {d}
  </span>
);

/** "Investigador, Social y Artístico". */
export const listaNombres = (ds: readonly Dimension[]) =>
  ds.map((d) => DIMENSION_INFO[d].nombre).reduce((t, n, i, a) => (i === 0 ? n : `${t}${i === a.length - 1 ? " y " : ", "}${n}`), "");

/** Pantalla de aviso con un solo botón (sin registro, sin test, sesión cerrada…). */
export function Aviso({ titulo, texto, href, accion }: { titulo: string; texto: string; href: string; accion: string }) {
  return (
    <div className="wrap narrow">
      <StepsBar actual={5} idioma="es" />
      <section className="card">
        <h1>{titulo}</h1>
        <p className="sub2">{texto}</p>
        <div className="actions">
          <Link href={href} className="btn btn-primary">
            {accion} <Flecha />
          </Link>
        </div>
      </section>
    </div>
  );
}

export type Ficha = { que_se_hace: string | null; cursos_tipicos: string | null; donde_se_trabaja?: string | null };

/** Ficha de una familia («Qué se hace», «Cursos típicos», «Dónde se trabaja»); omite lo vacío. */
export function FichaFamilia({ ficha, className }: { ficha: Ficha; className?: string }) {
  const filas = [
    ["Qué se hace", ficha.que_se_hace],
    ["Cursos típicos", ficha.cursos_tipicos],
    ["Dónde se trabaja", ficha.donde_se_trabaja],
  ].filter((x): x is [string, string] => !!x[1]?.trim());
  if (!filas.length) return <p className="small muted">La ficha de esta familia aún no está disponible.</p>;
  return (
    <dl className={className}>
      {filas.map(([t, d]) => (
        <div key={t}>
          <dt>{t}</dt>
          <dd>{d}</dd>
        </div>
      ))}
    </dl>
  );
}

// El id de la evaluación lo deja HU04 en sessionStorage. En el servidor no existe (undefined).
const sinSuscripcion = () => () => {};
function leerEvaluacionId() {
  try {
    return sessionStorage.getItem(CLAVE_EVALUACION);
  } catch {
    return null;
  }
}

/** undefined en el servidor, null si no hay registro en este navegador, o el id. */
export const useEvaluacionId = () => useSyncExternalStore(sinSuscripcion, leerEvaluacionId, () => undefined);
