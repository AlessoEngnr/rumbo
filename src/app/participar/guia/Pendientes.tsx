// Chips de pendientes del lienzo: hecho · ahora · por hacer.
import type { PendienteVista } from "@/lib/guia-estado";

const ESTADO = { hecho: "hecho", ahora: "lo que toca ahora", por_hacer: "por hacer" } as const;

export default function Pendientes({ lista, etiqueta }: { lista: PendienteVista[]; etiqueta: string }) {
  if (!lista.length) return null;
  return (
    <ul className="gu-pendientes" aria-label={etiqueta}>
      {lista.map((p, i) => (
        <li key={`${p.etiqueta}-${i}`} className={`gu-pend ${p.estado}`}>
          {p.etiqueta}
          <span className="sr"> ({ESTADO[p.estado]})</span>
        </li>
      ))}
    </ul>
  );
}
