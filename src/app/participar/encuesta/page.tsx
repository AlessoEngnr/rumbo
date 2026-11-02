import type { Metadata } from "next";
import Link from "next/link";
import StepsBar from "@/components/StepsBar";

export const metadata: Metadata = { title: "Encuesta · Rumbo" };

export default function PaginaEncuesta() {
  return (
    <div className="wrap narrow">
      <StepsBar actual={6} />
      <section className="card">
        <h1>Encuesta — HU12</h1>
        <p className="muted">Aquí irá la encuesta final (SUS y utilidad). Se implementa en HU12.</p>
        <div className="actions">
          <Link href="/participar/perfil" className="btn btn-ghost">
            Volver a mi perfil
          </Link>
        </div>
      </section>
    </div>
  );
}
