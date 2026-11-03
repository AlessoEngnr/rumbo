// fetch para las páginas del panel (cliente): devuelve el JSON o lanza el mensaje de error de la API.

export async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  // Sesión vencida: al recargar, el servidor lleva al acceso con clave.
  if (res.status === 401) window.location.reload();
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Ocurrió un problema. Intenta de nuevo.");
  return json as T;
}

export const mensaje = (e: unknown) => (e instanceof Error ? e.message : "Ocurrió un problema. Intenta de nuevo.");
