"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export default function FormularioClave({ destino }: { destino: string }) {
  const router = useRouter();
  const campo = useRef<HTMLInputElement>(null);
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!clave) {
      setError("Escribe la clave del evaluador.");
      campo.current?.focus();
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/panel/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clave }),
      });
      if (res.ok) {
        router.replace(destino);
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "No se pudo ingresar. Intenta de nuevo.");
    } catch {
      setError("No se pudo conectar con el servidor. Intenta de nuevo.");
    }
    setClave("");
    setEnviando(false);
    campo.current?.focus();
  }

  return (
    <form onSubmit={entrar} noValidate style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="field">
        <label htmlFor="clave">Clave del evaluador</label>
        <input
          ref={campo}
          id="clave"
          name="clave"
          className="input"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "clave-error" : undefined}
        />
      </div>
      {error && (
        <p id="clave-error" className="chip chip-bad" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary" type="submit" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
