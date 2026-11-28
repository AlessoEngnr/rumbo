// Idioma de la interfaz (botón ES / EN de la barra superior).
// Se traduce el recorrido de entrada y la encuesta: inicio, consentimiento, datos, mini test y SUS.
// La guía y el panel del evaluador quedan solo en español (sus textos y datos vienen de fuentes peruanas).
// Sin imports a propósito: lo usan el servidor (layout, inicio) y los componentes del navegador.

export type Idioma = "es" | "en";

/** Cookie con el idioma elegido; la lee el servidor para pintar la página ya en ese idioma. */
export const COOKIE_IDIOMA = "rumbo_idioma";

/** Cualquier valor desconocido cae en español, el idioma del estudio. */
export const leerIdioma = (valor: unknown): Idioma => (valor === "en" ? "en" : "es");

/** Diccionario por idioma: elige el texto según el idioma actual. */
export type Textos<T> = Record<Idioma, T>;
