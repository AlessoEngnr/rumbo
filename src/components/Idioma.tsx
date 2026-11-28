"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { COOKIE_IDIOMA, type Idioma } from "@/lib/idioma";

// Idioma de la interfaz en el navegador. El layout lo lee de la cookie y lo pasa como valor
// inicial, así la página llega pintada en el idioma correcto (sin parpadeo). Al cambiarlo se
// reescribe la cookie y se refrescan las partes de servidor (inicio, lang de <html>); el estado
// del navegador (test en curso, borrador de la encuesta) se conserva.

type ValorIdioma = { idioma: Idioma; cambiar: (nuevo: Idioma) => void };

const IdiomaCtx = createContext<ValorIdioma>({ idioma: "es", cambiar: () => {} });

export function ProveedorIdioma({ inicial, children }: { inicial: Idioma; children: ReactNode }) {
  const [idioma, setIdioma] = useState<Idioma>(inicial);
  const router = useRouter();

  const cambiar = useCallback(
    (nuevo: Idioma) => {
      document.cookie = `${COOKIE_IDIOMA}=${nuevo}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = nuevo;
      setIdioma(nuevo);
      router.refresh();
    },
    [router],
  );

  const valor = useMemo(() => ({ idioma, cambiar }), [idioma, cambiar]);
  return <IdiomaCtx.Provider value={valor}>{children}</IdiomaCtx.Provider>;
}

/** Idioma actual de la interfaz. */
export const useIdioma = () => useContext(IdiomaCtx).idioma;

/** Botón ES / EN de la barra superior. */
export function BotonIdioma() {
  const { idioma, cambiar } = useContext(IdiomaCtx);
  return (
    <div className="btn-idioma" role="group" aria-label={idioma === "en" ? "Language" : "Idioma"}>
      {(["es", "en"] as const).map((op) => (
        <button
          key={op}
          type="button"
          aria-pressed={idioma === op}
          aria-label={op === "es" ? "Español" : "English"}
          title={op === "es" ? "Español" : "English"}
          onClick={() => op !== idioma && cambiar(op)}
        >
          {op.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/** Aviso en inglés para las pantallas que solo están en español (la guía). */
export function AvisoSoloEspanol() {
  const idioma = useIdioma();
  if (idioma !== "en") return null;
  return (
    <p className="aviso-idioma" lang="en" role="note">
      This guide is available in Spanish only: its career data and sources are Peruvian.
    </p>
  );
}
