// Tests de src/lib/guia-sugerir.ts (fase 3 · Abre y elige) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { CANDIDATAS_POR_FAMILIA, candidatasSugerencia, sugerirPorRegla } from "../src/lib/guia-sugerir.ts";

const c = (id, familia_id, oferta) => ({ id, nombre: id.toUpperCase(), familia_id, oferta });
const CATALOGO = [
  c("med", "sal", { "13": 3, "15": 12 }),
  c("enf", "sal", { "13": 5 }),
  c("obs", "sal", { "15": 2 }),
  c("der", "der", { "13": 4 }),
  c("cpo", "der", { "13": 1 }),
  c("arq", "art", { "13": 2 }),
  c("dis", "art", { "11": 1 }), // no se ofrece en sus lugares
  c("ing", "ing", { "13": 6 }),
];
const RANKING = [
  { id: "sal", nombre: "Salud" },
  { id: "mus", nombre: "Música" }, // sin carreras: no cuenta como una de las 3
  { id: "der", nombre: "Derecho" },
  { id: "art", nombre: "Arte" },
  { id: "ing", nombre: "Ingeniería" },
];
const base = (cambios = {}) => ({
  catalogo: CATALOGO,
  ranking: RANKING,
  lugares: ["13"],
  nombresLugar: { "13": "La Libertad", "15": "Lima" },
  excluir: ["med"],
  tarjetasDe: (id) => (id === "cpo" ? 2 : 0),
  ...cambios,
});

test("candidatas: 3 familias con carreras en sus lugares, sin las que ya son foco", () => {
  const r = candidatasSugerencia(base());
  assert.deepEqual(r.map((x) => x.id), ["enf", "cpo", "der", "arq"]);
  // Ingeniería es la 4.ª familia con carreras: queda fuera. Música no tiene carreras y no cuenta.
  assert.ok(!r.some((x) => x.familia_id === "ing"));
  assert.deepEqual(r[0].oferta, [{ departamento: "13", nombre: "La Libertad", universidades: 5 }]);
  assert.equal(r[0].familia, "Salud");
});

test("candidatas: dentro de la familia, primero las que tienen tarjetas", () => {
  const r = candidatasSugerencia(base());
  // Ciencia Política tiene tarjetas y Derecho no: va primero aunque tenga menos oferta.
  assert.deepEqual(r.filter((x) => x.familia_id === "der").map((x) => x.id), ["cpo", "der"]);
});

test("candidatas: máximo por familia y lugares múltiples", () => {
  const muchas = Array.from({ length: CANDIDATAS_POR_FAMILIA + 3 }, (_, i) => c(`s${i}`, "sal", { "13": 1 }));
  const r = candidatasSugerencia(base({ catalogo: muchas, excluir: [] }));
  assert.equal(r.length, CANDIDATAS_POR_FAMILIA);
  const lima = candidatasSugerencia(base({ lugares: ["13", "15"], excluir: [] }));
  assert.deepEqual(lima.find((x) => x.id === "med").oferta.map((o) => o.nombre), ["La Libertad", "Lima"]);
});

test("regla: una por familia en el orden del ranking; completa si faltan familias", () => {
  const r = sugerirPorRegla(candidatasSugerencia(base()));
  assert.deepEqual(r.map((x) => x.carrera_id), ["enf", "cpo", "arq"]);
  assert.ok(r.every((x) => x.origen === "regla" && x.razon.includes("La Libertad")));
  // Con una sola familia se completa con sus otras carreras (en Lima también se ofrece Obstetricia).
  const soloSalud = sugerirPorRegla(candidatasSugerencia(base({ ranking: [RANKING[0]], lugares: ["13", "15"] })));
  assert.deepEqual(soloSalud.map((x) => x.carrera_id), ["enf", "obs"]);
  assert.deepEqual(sugerirPorRegla([]), []);
});
