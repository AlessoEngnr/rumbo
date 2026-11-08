// Comparte lo que no cambió entre dos versiones de un JSON (la pantalla de la guía la usa para
// redibujar solo lo que cambió). Sin dependencias: se usa en el cliente y en los tests de Node.

/**
 * El valor nuevo, reutilizando de `antes` todo lo que no cambió (mismo objeto). En las listas
 * de objetos con id, cada uno se compara con el de su mismo id (mensajes o notas que se añaden).
 */
export function conservar<T>(antes: T, nuevo: T): T {
  if (Object.is(antes, nuevo)) return antes;
  if (typeof antes !== "object" || typeof nuevo !== "object" || antes === null || nuevo === null) return nuevo;
  if (Array.isArray(antes) !== Array.isArray(nuevo)) return nuevo;
  if (Array.isArray(antes) && Array.isArray(nuevo)) {
    const conId = (x: unknown): x is { id: unknown } => typeof x === "object" && x !== null && "id" in x;
    const porId = new Map(antes.filter(conId).map((x) => [x.id, x]));
    const lista = nuevo.map((x, i) => conservar(conId(x) && porId.has(x.id) ? porId.get(x.id) : antes[i], x));
    return (lista.length === antes.length && lista.every((x, i) => x === antes[i]) ? antes : lista) as T;
  }
  const a = antes as Record<string, unknown>;
  const n = nuevo as Record<string, unknown>;
  const claves = Object.keys(n);
  const obj: Record<string, unknown> = {};
  let igual = claves.length === Object.keys(a).length;
  for (const k of claves) {
    obj[k] = conservar(a[k], n[k]);
    if (obj[k] !== a[k]) igual = false;
  }
  return (igual ? antes : obj) as T;
}
