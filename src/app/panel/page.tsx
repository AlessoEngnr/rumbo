import type { Metadata } from "next";
import Link from "next/link";
import { exigirSesion } from "@/lib/panel-sesion";
import CerrarSesion from "./CerrarSesion";

export const metadata: Metadata = { title: "Panel del evaluador · Rumbo" };

export default async function Panel() {
  await exigirSesion("/panel");
  return (
    <div className="wrap" style={{ maxWidth: 480 }}>
      <section className="card">
        <h1 style={{ fontSize: 26 }}>Panel del evaluador</h1>
        <Link href="/panel/catalogo" className="btn btn-primary">
          Catálogo de carreras
        </Link>
        <div className="actions end">
          <CerrarSesion />
        </div>
      </section>
    </div>
  );
}
