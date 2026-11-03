// Tests de src/lib/encuesta.ts (HU12) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { SUS_ITEMS, borradorVacio, faltantes, filaSus, validarEncuesta } from "../src/lib/encuesta.ts";

const ID = "3f8a2c1e-5b7d-4e9f-a1c2-0d4e6f8a9b1c";
const DIEZ = [4, 2, 5, 1, 4, 2, 5, 1, 4, 2];

test("SUS: 10 afirmaciones en el orden de Brooke (impares positivas, pares negativas)", () => {
  assert.equal(SUS_ITEMS.length, 10);
  assert.equal(SUS_ITEMS[0], "Creo que me gustaría utilizar este sistema con frecuencia.");
  assert.equal(SUS_ITEMS[1], "Encontré el sistema innecesariamente complejo.");
  assert.equal(SUS_ITEMS[9], "Necesité aprender muchas cosas antes de poder empezar a utilizar este sistema.");
});

test("validarEncuesta acepta 10 respuestas y utilidad de 1 a 5", () => {
  const v = validarEncuesta({ evaluacion_id: ID, respuestas: DIEZ, utilidad: 5 });
  assert.deepEqual(v, { datos: { evaluacion_id: ID, respuestas: DIEZ, utilidad: 5 } });
});

test("validarEncuesta rechaza lo que no cumple los checks de respuesta_sus y evaluacion.utilidad", () => {
  const casos = [
    null,
    { respuestas: DIEZ, utilidad: 3 },
    { evaluacion_id: "abc", respuestas: DIEZ, utilidad: 3 },
    { evaluacion_id: ID, respuestas: DIEZ.slice(0, 9), utilidad: 3 },
    { evaluacion_id: ID, respuestas: [...DIEZ, 3], utilidad: 3 },
    { evaluacion_id: ID, respuestas: [6, ...DIEZ.slice(1)], utilidad: 3 },
    { evaluacion_id: ID, respuestas: [0, ...DIEZ.slice(1)], utilidad: 3 },
    { evaluacion_id: ID, respuestas: [2.5, ...DIEZ.slice(1)], utilidad: 3 },
    { evaluacion_id: ID, respuestas: ["3", ...DIEZ.slice(1)], utilidad: 3 },
    { evaluacion_id: ID, respuestas: DIEZ, utilidad: 0 },
    { evaluacion_id: ID, respuestas: DIEZ, utilidad: 6 },
    { evaluacion_id: ID, respuestas: DIEZ },
  ];
  for (const c of casos) assert.ok("error" in validarEncuesta(c), JSON.stringify(c));
});

test("el error indica qué afirmación está fuera de rango", () => {
  const r = [...DIEZ];
  r[6] = 9;
  assert.match(validarEncuesta({ evaluacion_id: ID, respuestas: r, utilidad: 3 }).error, /afirmación 7/);
});

test("filaSus arma i1 … i10 sin reordenar ni invertir", () => {
  assert.deepEqual(filaSus(DIEZ), { i1: 4, i2: 2, i3: 5, i4: 1, i5: 4, i6: 2, i7: 5, i8: 1, i9: 4, i10: 2 });
});

test("faltantes cuenta las 11 respuestas (10 SUS + utilidad)", () => {
  const b = borradorVacio();
  assert.equal(faltantes(b), 11);
  b.sus = b.sus.map((_, i) => (i < 7 ? 3 : null));
  assert.equal(faltantes(b), 4);
  b.sus = DIEZ;
  b.utilidad = 4;
  assert.equal(faltantes(b), 0);
});
