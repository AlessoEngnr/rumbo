import Link from "next/link";
import Radar from "@/components/Radar";
import StepsBar from "@/components/StepsBar";

const EJEMPLO = { R: 55, I: 75, A: 30, S: 35, E: 40, C: 60 };

export default function Bienvenida() {
  return (
    <div className="wrap">
      <StepsBar actual={1} />
      <section className="welcome">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span className="eyebrow">Orientación vocacional · Trujillo 2026</span>
          <h1>Descubre qué carreras van contigo</h1>
          <p className="lead">
            Responde 30 preguntas cortas sobre actividades, ajusta tu perfil con ayuda de una guía
            con IA y mira qué familias de carreras te convienen y dónde estudiarlas en La Libertad.
          </p>
          <div className="actions">
            <Link href="/participar" className="btn btn-primary">
              Empezar
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <span className="muted small">Unos 15 minutos · anónimo · sin crear cuenta</span>
          </div>
        </div>
        <figure className="figure" style={{ margin: 0 }}>
          <Radar valores={EJEMPLO} max={260} />
          <figcaption className="muted xs">Ejemplo de perfil de intereses (RIASEC)</figcaption>
        </figure>
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: 16 }} aria-labelledby="como">
        <h2 id="como">Cómo funciona</h2>
        <ol className="howto">
          <li>
            <strong>Das tu consentimiento</strong>
            <span className="muted small">Participar es voluntario y puedes salir cuando quieras.</span>
          </li>
          <li>
            <strong>Datos básicos</strong>
            <span className="muted small">
              Etapa, edad y grado o ciclo. Recibes un código: nunca pedimos tu nombre.
            </span>
          </li>
          <li>
            <strong>Test y perfil</strong>
            <span className="muted small">
              Dices cuánto te gustan 30 actividades y ajustas tu perfil con la guía.
            </span>
          </li>
          <li>
            <strong>Encuesta final</strong>
            <span className="muted small">10 preguntas sobre qué tan fácil fue usar el sistema.</span>
          </li>
        </ol>
      </section>
    </div>
  );
}
