// Tests de las sugerencias en cola (HU10): una sugerencia solo vale para la pregunta a la que
// respondió. Antes, un clic viejo con un id que se repetía en la pregunta siguiente se guardaba
// como respuesta a otra pregunta. Runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { siguientePendiente } from "../src/lib/guia-agenda.ts";
import { SUGERENCIA_VENCIDA, claveObjetivo, elegirSugerencia, sugerenciasDe } from "../src/lib/guia-textos.ts";
import { validarAccion } from "../src/lib/guia-acciones.ts";

const OTUZCO = "1306";
const tray = (destino, horas) => ({ origen_provincia: OTUZCO, destino_departamento: destino, km: horas * 50, horas, sin_ruta: false });
const TRAYECTOS = { "13": tray("13", 5), "15": tray("15", 11) }; // las dos piden lejanía
const CTX = {
  provincia: "Otuzco",
  departamentos: { "13": { nombre: "La Libertad", capital: "Trujillo" }, "15": { nombre: "Lima", capital: "Lima" } },
  trayectos: TRAYECTOS,
  carreras: {},
  tarjetas: {},
  reacciones: {},
  datosFoco: null,
};
const agenda = (notas = []) => ({
  fase: 1,
  residencia_provincia: OTUZCO,
  lugares_estudio: ["13", "15"],
  lugares_no_sabe: false,
  carreras_en_mente: [],
  no_sabe_carreras: false,
  presiones: [],
  foco_actual: null,
  notas,
  trayectos: TRAYECTOS,
  familiaDeCarrera: {},
  familiaTop1Test: null,
  carrerasTop1EnLugares: [],
  tarjetas: [],
  perfiles: {},
});
const lugar = (d, valor) => ({ tipo: "lugar", activa: true, departamento: d, valor, resumen: "x" });
const EVAL = "44444444-4444-4444-4444-444444444444";

test("«Lo pensaría» tocado para La Libertad no se guarda en Lima", () => {
  // En pantalla: la pregunta de La Libertad, con sus chips.
  const deLaLibertad = siguientePendiente(agenda());
  assert.deepEqual(deLaLibertad, { tipo: "lejania", departamento: "13" });
  const enPantalla = claveObjetivo(deLaLibertad);

  // Toca «Me animo»: se guarda y la pregunta pasa a Lima.
  assert.ok(elegirSugerencia(deLaLibertad, CTX, "me_animo", enPantalla));
  const deLima = siguientePendiente(agenda([lugar("13", "me_animo")]));
  assert.deepEqual(deLima, { tipo: "lejania", departamento: "15" });

  // Mientras cargaba, también tocó «Lo pensaría» de La Libertad. Ese id existe en la
  // pregunta de Lima (por eso antes se guardaba ahí)…
  assert.ok(sugerenciasDe(deLima, CTX).some((s) => s.id === "lo_pensaria"));
  // …pero viaja con la clave de La Libertad, así que se rechaza.
  assert.equal(elegirSugerencia(deLima, CTX, "lo_pensaria", enPantalla), null);
  // Con la clave de Lima (si la toca ahora, en la pregunta de Lima) sí vale.
  assert.equal(elegirSugerencia(deLima, CTX, "lo_pensaria", claveObjetivo(deLima))?.efecto.valor, "lo_pensaria");
  assert.match(SUGERENCIA_VENCIDA, /pregunta anterior/);
});

test("claveObjetivo distingue cada pendiente aunque compartan el tipo", () => {
  const claves = [
    { tipo: "lejania", departamento: "13" },
    { tipo: "lejania", departamento: "15" },
    { tipo: "motivo", carrera_id: "c-med" },
    { tipo: "motivo", carrera_id: "c-der" },
    { tipo: "presion", presion: "familia" },
    { tipo: "porque", carrera_id: "c-med", tarjeta_id: "t1" },
    { tipo: "porque", carrera_id: "c-med", tarjeta_id: "t2" },
    { tipo: "eje", carrera_id: "c-med", eje: "estudios" },
    { tipo: "residencia" },
    { tipo: "listo1" },
  ].map(claveObjetivo);
  assert.equal(new Set(claves).size, claves.length);
  assert.equal(claveObjetivo({ tipo: "lejania", departamento: "15" }), "lejania:15");
  assert.equal(claveObjetivo({ tipo: "residencia" }), "residencia");
});

test("validarAccion: la sugerencia exige la clave de su pregunta", () => {
  assert.match(validarAccion({ evaluacion_id: EVAL, tipo: "sugerencia", id: "me_animo" }).error, /Recarga/);
  assert.deepEqual(validarAccion({ evaluacion_id: EVAL, tipo: "sugerencia", id: "me_animo", para: "lejania:13" }).accion, {
    tipo: "sugerencia",
    id: "me_animo",
    para: "lejania:13",
  });
});
