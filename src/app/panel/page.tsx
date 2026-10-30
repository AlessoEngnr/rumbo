import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Panel del evaluador · Rumbo" };

export default function Panel() {
  // TODO(HU05): verificar la sesión del evaluador; sin sesión, mostrar el acceso con clave.
  return (
    <div className="wrap" style={{ maxWidth: 480 }}>
      <section className="card">
        <h1 style={{ fontSize: 26 }}>Panel del evaluador</h1>
        <p className="muted">Acceso con clave en HU05.</p>
        <Link href="/panel/catalogo" className="btn btn-primary">
          Catálogo de carreras
        </Link>
      </section>
    </div>
  );
}
