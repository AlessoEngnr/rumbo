import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Plus_Jakarta_Sans } from "next/font/google";
import Topbar from "@/components/Topbar";
import "./globals.css";

// Conectadas a --display y --body en globals.css.
const display = Plus_Jakarta_Sans({
  variable: "--font-display",
  weight: ["600", "700"],
  subsets: ["latin"],
});

const body = Atkinson_Hyperlegible_Next({
  variable: "--font-body",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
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
