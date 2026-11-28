import Link from "next/link";
import BotonTema from "./BotonTema";
import { BotonIdioma } from "./Idioma";

/** Barra superior con el logo (brújula), la marca y, a la derecha, el idioma (ES / EN) y el modo claro / oscuro. */
export default function Topbar() {
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link href="/" className="brand" style={{ color: "var(--ink)", textDecoration: "none" }}>
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M15.5 8.5l-2 5-5 2 2-5z" fill="currentColor" />
          </svg>
          Rumbo
        </Link>
        <div className="topbar-acciones">
          <BotonIdioma />
          <BotonTema />
        </div>
      </div>
    </header>
  );
}
