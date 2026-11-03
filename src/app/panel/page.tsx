import type { Metadata } from "next";
import Link from "next/link";
import { exigirSesion } from "@/lib/panel-sesion";
import CerrarSesion from "./CerrarSesion";
import PanelEvaluador from "./PanelEvaluador";
import { PESTANAS } from "./pestanas";

export const metadata: Metadata = { title: "Panel del evaluador · Rumbo" };

export default async function Panel({ searchParams }: PageProps<"/panel">) {
  await exigirSesion("/panel");
  const { pestana } = await searchParams;
  const inicial = PESTANAS.find(([p]) => p === pestana)?.[0] ?? "avance";
  return (
    <div className="wrap wide">
      <div className="admin-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 style={{ fontSize: 28 }}>Panel del evaluador</h1>
          <p className="muted">Estudio de usabilidad · Trujillo 2026</p>
        </div>
        <div className="actions">
          <Link href="/panel/catalogo" className="btn btn-ghost btn-sm">
            Catálogo de carreras
          </Link>
          <CerrarSesion />
        </div>
      </div>
      <PanelEvaluador inicial={inicial} />
    </div>
  );
}
