import type { Metadata } from "next";

export const metadata: Metadata = { title: "Panel del evaluador · Rumbo" };

export default function Panel() {
  return (
    <div className="wrap" style={{ maxWidth: 480 }}>
      <section className="card">
        <h1 style={{ fontSize: 26 }}>Panel del evaluador</h1>
        <p className="muted">Acceso con clave en HU05.</p>
      </section>
    </div>
  );
}
