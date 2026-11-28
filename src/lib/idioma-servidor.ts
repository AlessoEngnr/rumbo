import { cookies } from "next/headers";
import { COOKIE_IDIOMA, leerIdioma, type Idioma } from "./idioma";

/** Idioma elegido por el visitante (cookie). Solo en el servidor: layout y páginas de servidor. */
export async function idiomaServidor(): Promise<Idioma> {
  return leerIdioma((await cookies()).get(COOKIE_IDIOMA)?.value);
}
