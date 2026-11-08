// Tests de src/lib/conservar.ts con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { conservar } from "../src/lib/conservar.ts";

test("lo que no cambió es el mismo objeto; lo que cambió es nuevo", () => {
  const antes = { fase: 1, lugares: [{ codigo: "13", nota: { valor: "me_animo" } }], ranking: [{ id: "sal", final: 70 }] };
  const llega = JSON.parse(JSON.stringify(antes));
  llega.ranking[0].final = 62;
  const r = conservar(antes, llega);
  assert.equal(r.lugares, antes.lugares);
  assert.notEqual(r.ranking, antes.ranking);
  assert.deepEqual(r, llega);
  assert.equal(conservar(antes, JSON.parse(JSON.stringify(antes))), antes);
});

test("en listas con id, cada elemento se compara con el de su mismo id", () => {
  const m1 = { id: "a", texto: "hola" };
  const m2 = { id: "b", texto: "qué tal" };
  const r = conservar([m1, m2], [{ id: "x", texto: "nuevo" }, { id: "a", texto: "hola" }, { id: "b", texto: "qué tal" }]);
  assert.equal(r[1], m1);
  assert.equal(r[2], m2);
  assert.deepEqual(r[0], { id: "x", texto: "nuevo" });
});

test("una clave que desaparece o un null también cuentan como cambio", () => {
  assert.deepEqual(conservar({ a: 1, b: 2 }, { a: 1 }), { a: 1 });
  assert.equal(conservar({ fase2: { x: 1 } }, { fase2: null }).fase2, null);
});
