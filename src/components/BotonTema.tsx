"use client";

import { useSyncExternalStore } from "react";
import { useIdioma } from "./Idioma";

// Botón de modo claro / oscuro (esquina de la barra superior).
// El tema elegido se guarda en localStorage y se aplica con data-theme en <html>;
// los colores de cada tema ya están en globals.css. Sin elección guardada, sigue al sistema.
// El script de layout.tsx (SCRIPT_TEMA) aplica el tema guardado antes de pintar, sin parpadeo.

export const CLAVE_TEMA = "rumbo.tema";
type Tema = "light" | "dark";

const AVISO = "rumbo:tema";
const consultaOscuro = () => window.matchMedia("(prefers-color-scheme: dark)");

function leerTema(): Tema {
  const elegido = document.documentElement.dataset.theme;
  if (elegido === "light" || elegido === "dark") return elegido;
  return consultaOscuro().matches ? "dark" : "light";
}

function suscribir(avisar: () => void) {
  const mq = consultaOscuro();
  mq.addEventListener("change", avisar);
  window.addEventListener(AVISO, avisar);
  return () => {
    mq.removeEventListener("change", avisar);
    window.removeEventListener(AVISO, avisar);
  };
}

function aplicar(tema: Tema) {
  document.documentElement.dataset.theme = tema;
  try {
    localStorage.setItem(CLAVE_TEMA, tema);
  } catch {
    // Modo privado estricto: el tema dura hasta recargar.
  }
  window.dispatchEvent(new Event(AVISO));
}

export default function BotonTema() {
  // En el servidor no se conoce el tema: null y el botón se pinta sin ícono hasta hidratar.
  const tema = useSyncExternalStore(suscribir, leerTema, () => null);
  const siguiente: Tema = tema === "dark" ? "light" : "dark";
  const en = useIdioma() === "en";
  const etiqueta =
    siguiente === "dark"
      ? en ? "Switch to dark mode" : "Cambiar a modo oscuro"
      : en ? "Switch to light mode" : "Cambiar a modo claro";

  return (
    <button
      type="button"
      className="btn-tema"
      onClick={() => aplicar(siguiente)}
      aria-label={etiqueta}
      title={etiqueta}
      disabled={tema === null}
    >
      {tema === "dark" ? (
        // Sol: ahora está oscuro, el botón lleva a claro.
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : tema === "light" ? (
        // Luna: ahora está claro, el botón lleva a oscuro.
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      ) : null}
    </button>
  );
}
