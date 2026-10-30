"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function CerrarSesion() {
  const router = useRouter();
  const [saliendo, setSaliendo] = useState(false);

  async function salir() {
    setSaliendo(true);
    try {
      await fetch("/api/panel/logout", { method: "POST" });
    } finally {
      router.replace("/panel/login");
      router.refresh();
    }
  }

  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={salir} disabled={saliendo}>
      {saliendo ? "Cerrando…" : "Cerrar sesión"}
    </button>
  );
}
