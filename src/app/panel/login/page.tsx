import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ERROR_CONFIGURACION, configPanel, haySesion } from "@/lib/panel-sesion";
import FormularioClave from "./FormularioClave";

export const metadata: Metadata = { title: "Acceso · Panel del evaluador · Rumbo" };

/** Solo se vuelve a rutas internas del panel (evita redirecciones abiertas). */
function destinoSeguro(desde: string | string[] | undefined) {
  return typeof desde === "string" && /^\/panel(\/(?!\/)|\?|$)/.test(desde) && !desde.startsWith("/panel/login")
    ? desde
    : "/panel";
}

export default async function Login({ searchParams }: PageProps<"/panel/login">) {
  const destino = destinoSeguro((await searchParams).desde);
  if (await haySesion()) redirect(destino);
  const configurado = configPanel() !== null;

  return (
    <div className="wrap" style={{ maxWidth: 480 }}>
      <section className="card" aria-labelledby="t-login">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1 id="t-login" style={{ fontSize: 26 }}>
            Panel del evaluador
          </h1>
          <p className="muted">Acceso solo para el equipo, con la clave compartida del estudio.</p>
        </div>
        {configurado ? (
          <FormularioClave destino={destino} />
        ) : (
          <p className="chip chip-bad" role="alert">
            {ERROR_CONFIGURACION}
          </p>
        )}
      </section>
    </div>
  );
}
