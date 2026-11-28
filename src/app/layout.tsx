import type { Metadata } from "next";
import localFont from "next/font/local";
import { ProveedorIdioma } from "@/components/Idioma";
import Topbar from "@/components/Topbar";
import { idiomaServidor } from "@/lib/idioma-servidor";
import "./globals.css";

// Conectadas a --display y --body en globals.css.
const display = localFont({
  variable: "--font-display",
  src: [
    { path: "./fonts/plus-jakarta-sans-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/plus-jakarta-sans-latin-700-normal.woff2", weight: "700" },
  ],
});

const body = localFont({
  variable: "--font-body",
  src: [
    { path: "./fonts/atkinson-hyperlegible-next-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/atkinson-hyperlegible-next-latin-700-normal.woff2", weight: "700" },
  ],
  adjustFontFallback: false,
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
});

// Aplica el tema guardado (BotonTema.tsx, clave "rumbo.tema") antes de pintar, para que no parpadee.
const SCRIPT_TEMA =
  'try{var t=localStorage.getItem("rumbo.tema");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}';

export const metadata: Metadata = {
  title: "Rumbo",
  description: "Orientación vocacional con IA para estudiantes de La Libertad.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const idioma = await idiomaServidor();
  return (
    // suppressHydrationWarning: SCRIPT_TEMA pone data-theme en <html> antes de que React hidrate.
    <html lang={idioma} className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body>
        <ProveedorIdioma inicial={idioma}>
          <Topbar />
          <main>{children}</main>
        </ProveedorIdioma>
      </body>
    </html>
  );
}