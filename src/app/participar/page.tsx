import type { Metadata } from "next";
import StepsBar from "@/components/StepsBar";

export const metadata: Metadata = { title: "Participar · Rumbo" };

export default function Participar() {
  return (
    <div className="wrap narrow">
      <StepsBar actual={2} />
      <section className="card">
        <h1>Consentimiento</h1>
        <p className="muted">Se implementa en HU04.</p>
      </section>
    </div>
  );
}
