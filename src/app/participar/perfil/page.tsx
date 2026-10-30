import type { Metadata } from "next";
import StepsBar from "@/components/StepsBar";

export const metadata: Metadata = { title: "Tu perfil · Rumbo" };

export default function PaginaPerfil() {
  return (
    <div className="wrap narrow">
      <StepsBar actual={5} />
      <section className="card">
        <h1>Tu perfil</h1>
        <p className="muted">Se implementa en HU08.</p>
      </section>
    </div>
  );
}
