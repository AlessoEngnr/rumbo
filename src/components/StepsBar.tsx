export const PASOS = [
  "Bienvenida",
  "Consentimiento",
  "Tus datos",
  "Mini test",
  "Tu perfil",
  "Encuesta",
] as const;

export type Paso = 1 | 2 | 3 | 4 | 5 | 6;

/** Barra de progreso del flujo del participante. `actual` va de 1 a 6. */
export default function StepsBar({ actual }: { actual: Paso }) {
  const on = actual - 1;
  return (
    <>
      <ol className="steps" aria-label={`Paso ${actual} de ${PASOS.length}: ${PASOS[on]}`}>
        {PASOS.map((nombre, i) => (
          <li
            key={nombre}
            className={i === on ? "on" : i < on ? "done" : undefined}
            aria-current={i === on ? "step" : undefined}
          >
            <span>{nombre}</span>
          </li>
        ))}
      </ol>
      <p className="steps-cap" aria-hidden="true">
        Paso {actual} de {PASOS.length} · {PASOS[on]}
      </p>
    </>
  );
}
