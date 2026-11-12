// Tests de src/lib/guia-balanza.ts (fase 4 · Pon en la balanza) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { coincidencias, mejoresPorCriterio, puntajeGusto, valorNumerico } from "../src/lib/guia-balanza.ts";

const fila = (carrera_id, v) => ({ carrera_id, gusto: null, afinidad: null, duracion: null, ingresos: null, costo: null, cercania: null, ...v });

test("mejores por criterio: mayor o menor según el criterio, con empates", () => {
  const m = mejoresPorCriterio([
    fila("der", { gusto: 2, duracion: 6, costo: 1200, cercania: 11, afinidad: 70 }),
    fila("arq", { gusto: 2, duracion: 5, costo: null, cercania: 0, afinidad: 75 }),
    fila("enf", { gusto: -1, duracion: 5, costo: 900, cercania: 0, afinidad: 75 }),
  ]);
  assert.deepEqual(m.gusto, ["der", "arq"]);
  assert.deepEqual(m.duracion, ["arq", "enf"]);
  assert.deepEqual(m.costo, ["enf"]);
  assert.deepEqual(m.cercania, ["arq", "enf"]);
  assert.deepEqual(m.afinidad, ["arq", "enf"]);
  // Sin datos (o un solo dato) el criterio no distingue.
  assert.deepEqual(m.ingresos, []);
});

test("mejores: si todas valen lo mismo, nadie destaca", () => {
  const m = mejoresPorCriterio([fila("a", { duracion: 5 }), fila("b", { duracion: 5 })]);
  assert.deepEqual(m.duracion, []);
});

test("coincidencias en el orden de las prioridades", () => {
  const m = { gusto: ["a"], afinidad: [], duracion: ["a", "b"], ingresos: [], costo: ["a"], cercania: [] };
  assert.deepEqual(coincidencias("a", m, ["costo", "gusto", "cercania"]), ["costo", "gusto"]);
  assert.deepEqual(coincidencias("b", m, ["costo"]), []);
});

test("gusto y valores numéricos", () => {
  assert.equal(puntajeGusto([]), null);
  assert.equal(puntajeGusto(["entusiasma", "aceptaria", "desanimaria", "entusiasma"]), 1);
  assert.equal(valorNumerico(5, "min"), 5);
  assert.equal(valorNumerico("5", "min"), 5);
  assert.equal(valorNumerico({ min: 930, max: 6100 }, "max"), 6100);
  assert.equal(valorNumerico({ min: 930 }, "max"), 930);
  assert.equal(valorNumerico({ texto: "x" }, "max"), null);
  assert.equal(valorNumerico(null, "min"), null);
});
