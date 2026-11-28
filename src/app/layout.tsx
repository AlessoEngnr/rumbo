import type { Metadata } from "next";
import localFont from "next/font/local";
import Topbar from "@/components/Topbar";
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

export const metadata: Metadata = {
  title: "Rumbo",
  description: "Orientación vocacional con IA para estudiantes de La Libertad.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`}>
      <body>
        <Topbar />
        <main>{children}</main>
      </body>
    </html>
  );
}