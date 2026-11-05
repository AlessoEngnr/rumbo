// Tests de las tarjetas de grupo (data/catalogo/grupos-carrera.csv) en scripts/lib/hechos-tarjetas.mjs: npm test
// Una tarjeta cuya carrera es un grupo se copia a cada carrera del grupo, con su familia y ref {ref}-{carrera_id}.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearContexto, expandirTarjeta, importar } from "../scripts/lib/hechos-tarjetas.mjs";

const ID = {
  agro: "0a1b2c3d-0000-4000-8000-000000000001",
  ingAgro: "0a1b2c3d-0000-4000-8000-000000000002",
  agroTrop: "0a1b2c3d-0000-4000-8000-000000000003",
  der: "0a1b2c3d-0000-4000-8000-000000000004",
};

function contexto(grupos) {
  return crearContexto({
    hoy: "2026-11-04",
    atributos: [{ clave: "duracion_anios", aplica_a: "oferta", tipo_valor: "numero", opciones: null, vigencia_dias: 730, fuentes_permitidas: ["web_universidad"] }],
    fuentes: [{ clave: "web_universidad", id: "f0", activa: true }],
    familias: [{ id: "nat", nombre: "Ciencias naturales" }, { id: "ing", nombre: "Ingeniería" }, { id: "der", nombre: "Derecho" }],
    carreras: [
      { id: ID.agro, nombre: "Agronomía", nombre_sunedu: "AGRONOMÍA", familia_id: "nat", activo: true },
      { id: ID.ingAgro, nombre: "Ingeniería Agronómica", nombre_sunedu: "INGENIERÍA AGRONÓMICA", familia_id: "ing", activo: true },
      { id: ID.agroTrop, nombre: "Agronomía Tropical", nombre_sunedu: "AGRONOMÍA TROPICAL", familia_id: "nat", activo: false },
      { id: ID.der, nombre: "Derecho", nombre_sunedu: "DERECHO", familia_id: "der", activo: true },
    ],
    instituciones: [],
    ofertas: [],
    programas: [],
    grupos: grupos ?? [
      { grupo: "Agronomía", carrera_id: ID.agro, nombre: "Agronomía" },
      { grupo: "Agronomía", carrera_id: ID.ingAgro, nombre: "Ingeniería Agronómica" },
      { grupo: "Agronomía", carrera_id: ID.agroTrop, nombre: "Agronomía Tropical" },
    ],
  });
}

const tarjeta = (linea, datos) => ({
  linea,
  sobrantes: false,
  datos: { ref_externa: "G-AGR-1", familia: "nat", carrera: "Agronomía", tipo: "duro", titulo: "Campo y sol", texto: "Buena parte del trabajo es en el campo.", eje: "lugar", hechos_refs: "", orden: "1", ...datos },
});

// db falsa que guarda lo que se le pide insertar.
function dbFalsa() {
  const guardadas = [];
  return {
    guardadas,
    from: () => ({ upsert: async (registro) => { guardadas.push(registro); return { error: null }; } }),
  };
}

test("grupo: la tarjeta se copia a cada carrera activa, con su familia y ref {ref}-{carrera_id}", async () => {
  const db = dbFalsa();
  const r = await importar({ db, ctx: contexto(), tarjetas: [tarjeta(2)] });
  assert.deepEqual(r.map((x) => [x.ref, x.resultado]), [[`G-AGR-1-${ID.agro}`, "insertado"], [`G-AGR-1-${ID.ingAgro}`, "insertado"]]);
  // Agronomía (nat) e Ingeniería Agronómica (ing) comparten la tarjeta; la carrera inactiva se salta.
  assert.deepEqual(db.guardadas.map((g) => [g.ref_externa, g.familia_id, g.carrera_id]), [
    [`G-AGR-1-${ID.agro}`, "nat", ID.agro],
    [`G-AGR-1-${ID.ingAgro}`, "ing", ID.ingAgro],
  ]);
  assert.ok(db.guardadas.every((g) => g.titulo === "Campo y sol" && g.tipo === "duro" && g.eje === "lugar" && g.orden === 1));
});

test("grupo: el nombre del grupo no distingue mayúsculas ni tildes", () => {
  const e = expandirTarjeta(contexto(), { ref_externa: "G1", familia: "nat", carrera: "AGRONOMIA" });
  assert.deepEqual(e.filas.map((f) => f.carrera), [ID.agro, ID.ingAgro]);
});

test("grupo: si una copia falla no se guarda ninguna, y el error se informa una sola vez", async () => {
  const db = dbFalsa();
  const r = await importar({ db, ctx: contexto(), tarjetas: [tarjeta(2, { texto: "Una. Dos. Tres. Cuatro." })] });
  assert.equal(db.guardadas.length, 0);
  assert.equal(r.length, 1);
  assert.equal(r[0].ref, "G-AGR-1");
  assert.equal(r[0].resultado, "rechazado");
  assert.deepEqual(r[0].errores.map((e) => e.columna), ["texto"]);
});

test("grupo: la ref_externa no puede pasar de 23 caracteres (se le añade el id)", async () => {
  const r = await importar({ db: null, ctx: contexto(), tarjetas: [tarjeta(2, { ref_externa: "X".repeat(24) })], dryRun: true });
  assert.equal(r[0].resultado, "rechazado");
  assert.match(r[0].errores[0].motivo, /hasta 23 caracteres/);
});

test("grupo: una carrera del grupo que no está en el catálogo rechaza la tarjeta", async () => {
  const ctx = contexto([{ grupo: "Agronomía", carrera_id: ID.agro }, { grupo: "Agronomía", carrera_id: "0a1b2c3d-0000-4000-8000-0000000000ff" }]);
  const r = await importar({ db: null, ctx, tarjetas: [tarjeta(2)], dryRun: true });
  assert.equal(r.length, 1);
  assert.match(r[0].errores[0].motivo, /no está en el catálogo/);
});

test("grupo: la misma ref de grupo dos veces se rechaza la segunda", async () => {
  const r = await importar({ db: null, ctx: contexto(), tarjetas: [tarjeta(2), tarjeta(3)], dryRun: true });
  assert.deepEqual(r.map((x) => [x.fila, x.resultado]), [[2, "insertado"], [2, "insertado"], [3, "rechazado"]]);
  assert.ok(r[2].errores.some((e) => /repetido: ya está en la fila 2/.test(e.motivo)));
});

test("sin grupo: una carrera normal se guarda como antes, sin sufijo y con la familia de la fila", async () => {
  const db = dbFalsa();
  const r = await importar({ db, ctx: contexto(), tarjetas: [tarjeta(2, { ref_externa: "T-DER-1", familia: "der", carrera: "Derecho" })] });
  assert.deepEqual(r.map((x) => [x.ref, x.resultado]), [["T-DER-1", "insertado"]]);
  assert.deepEqual([db.guardadas[0].familia_id, db.guardadas[0].carrera_id], ["der", ID.der]);
});

test("sin grupos cargados: el nombre se busca como carrera", async () => {
  const r = await importar({ db: null, ctx: contexto([]), tarjetas: [tarjeta(2)], dryRun: true });
  assert.deepEqual(r.map((x) => [x.ref, x.resultado]), [["G-AGR-1", "insertado"]]);
});
