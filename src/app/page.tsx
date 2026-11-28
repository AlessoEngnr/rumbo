import Link from "next/link";
import Radar from "@/components/Radar";
import StepsBar from "@/components/StepsBar";
import type { Textos } from "@/lib/idioma";
import { idiomaServidor } from "@/lib/idioma-servidor";

const EJEMPLO = { R: 55, I: 75, A: 30, S: 35, E: 40, C: 60 };

const T: Textos<{
  ceja: string;
  titulo: string;
  lead: string;
  empezar: string;
  nota: string;
  figura: string;
  como: string;
  pasos: [string, string][];
}> = {
  es: {
    ceja: "Orientación vocacional · Trujillo 2026",
    titulo: "Descubre qué carreras van contigo",
    lead:
      "Responde 30 preguntas cortas sobre actividades, ajusta tu perfil con ayuda de una guía con IA y mira qué familias de carreras te convienen y dónde estudiarlas en La Libertad.",
    empezar: "Empezar",
    nota: "Unos 15 minutos · anónimo · sin crear cuenta",
    figura: "Ejemplo de perfil de intereses (RIASEC)",
    como: "Cómo funciona",
    pasos: [
      ["Das tu consentimiento", "Participar es voluntario y puedes salir cuando quieras."],
      ["Datos básicos", "Etapa, edad y grado o ciclo. Recibes un código: nunca pedimos tu nombre."],
      ["Test y perfil", "Dices cuánto te gustan 30 actividades y ajustas tu perfil con la guía."],
      ["Encuesta final", "10 preguntas sobre qué tan fácil fue usar el sistema."],
    ],
  },
  en: {
    ceja: "Career guidance · Trujillo 2026",
    titulo: "Find out which careers suit you",
    lead:
      "Answer 30 short questions about activities, refine your profile with an AI guide, and see which career families fit you and where to study them in La Libertad, Peru.",
    empezar: "Get started",
    nota: "About 15 minutes · anonymous · no account needed",
    figura: "Example of an interest profile (RIASEC)",
    como: "How it works",
    pasos: [
      ["Give your consent", "Taking part is voluntary and you can leave at any time."],
      ["Basic details", "Stage, age and school year or semester. You get a code: we never ask for your name."],
      ["Test and profile", "Rate how much you like 30 activities and refine your profile with the guide."],
      ["Final survey", "10 questions about how easy the system was to use."],
    ],
  },
};

export default async function Bienvenida() {
  const t = T[await idiomaServidor()];
  return (
    <div className="wrap">
      <StepsBar actual={1} />
      <section className="welcome">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span className="eyebrow">{t.ceja}</span>
          <h1>{t.titulo}</h1>
          <p className="lead">{t.lead}</p>
          <div className="actions">
            <Link href="/participar" className="btn btn-primary">
              {t.empezar}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <span className="muted small">{t.nota}</span>
          </div>
        </div>
        <figure className="figure" style={{ margin: 0 }}>
          <Radar valores={EJEMPLO} max={260} />
          <figcaption className="muted xs">{t.figura}</figcaption>
        </figure>
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: 16 }} aria-labelledby="como">
        <h2 id="como">{t.como}</h2>
        <ol className="howto">
          {t.pasos.map(([titulo, texto]) => (
            <li key={titulo}>
              <strong>{titulo}</strong>
              <span className="muted small">{texto}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
