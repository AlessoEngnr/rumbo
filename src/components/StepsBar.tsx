"use client";

import type { Idioma, Textos } from "@/lib/idioma";
import { useIdioma } from "./Idioma";

export const PASOS: Textos<readonly string[]> = {
  es: ["Bienvenida", "Consentimiento", "Tus datos", "Mini test", "Guía", "Encuesta"],
  en: ["Welcome", "Consent", "Your details", "Mini test", "Guide", "Survey"],
};

export type Paso = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Barra de progreso del flujo del participante. `actual` va de 1 a 6.
 * `idioma` fija el idioma (la guía, que solo está en español, pasa "es"); si no, sigue al botón ES / EN.
 */
export default function StepsBar({ actual, idioma }: { actual: Paso; idioma?: Idioma }) {
  const actualIdioma = useIdioma();
  const id = idioma ?? actualIdioma;
  const pasos = PASOS[id];
  const on = actual - 1;
  const paso = id === "en" ? "Step" : "Paso";
  const de = id === "en" ? "of" : "de";
  return (
    <>
      <ol className="steps" aria-label={`${paso} ${actual} ${de} ${pasos.length}: ${pasos[on]}`} lang={idioma}>
        {pasos.map((nombre, i) => (
          <li
            key={nombre}
            className={i === on ? "on" : i < on ? "done" : undefined}
            aria-current={i === on ? "step" : undefined}
          >
            <span>{nombre}</span>
          </li>
        ))}
      </ol>
      <p className="steps-cap" aria-hidden="true">
        {paso} {actual} {de} {pasos.length} · {pasos[on]}
      </p>
    </>
  );
}
