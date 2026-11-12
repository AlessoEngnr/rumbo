// Tests del validador de la IA (src/lib/guia-ia.ts, sección 10 de docs/guia-ia.md): npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { numerosDe, validarSugerencias, validarTurno } from "../src/lib/guia-ia.ts";

const PERMISOS = {
  mensajeParticipante: "Uf, una vez al mes es poco. Me gusta debatir y defender a la gente.",
  hechos: { "tray:1306-15": "≈ 11 h por carretera (estimado)", h1: "S/ 930 – 6100" },
  otrosNumeros: ["Medicina: 78"],
  lugares: ["15"],
  carrerasEnMente: ["c-der"],
  presiones: ["familia"],
  tarjetasConReaccion: ["t-1"],
};
const salida = (cambios = {}) => ({
  mensaje: "Entiendo. Son unas 11 horas, aproximadamente.",
  hechos_usados: ["tray:1306-15"],
  notas: [],
  alerta_bienestar: false,
  fuera_de_tema: false,
  ...cambios,
});

test("números: sin separadores", () => {
  assert.deepEqual(numerosDe("S/ 930 – 6,100 y 1.5 h"), ["930", "6100", "15"]);
});

test("V1: forma inválida pide reintento", () => {
  assert.match(validarTurno("hola", PERMISOS).fallos[0], /V1/);
  assert.match(validarTurno(salida({ mensaje: "" }), PERMISOS).fallos[0], /V1/);
  assert.match(validarTurno(salida({ mensaje: "x".repeat(701) }), PERMISOS).fallos[0], /V1/);
  assert.match(validarTurno(salida({ notas: null }), PERMISOS).fallos[0], /V1/);
});

test("V2 y V3: hechos fuera de la lista y cifras inventadas", () => {
  assert.match(validarTurno(salida({ hechos_usados: ["inventado"] }), PERMISOS).fallos[0], /V2/);
  assert.match(validarTurno(salida({ mensaje: "Ganarías S/ 9000 al mes." }), PERMISOS).fallos[0], /V3.*9000/);
  // Una cifra de un hecho permitido que no se listó se acepta y se agrega a hechos_usados.
  const r = validarTurno(salida({ mensaje: "Los egresados ganan de S/ 930 a 6100.", hechos_usados: [] }), PERMISOS);
  assert.deepEqual(r.fallos, []);
  assert.deepEqual(r.salida.hechos_usados, ["h1"]);
  // Números del perfil o del propio alumno, también.
  assert.deepEqual(validarTurno(salida({ mensaje: "Tu afinidad con Salud es 78.", hechos_usados: [] }), PERMISOS).fallos, []);
});

test("V4: sin enlaces", () => {
  assert.match(validarTurno(salida({ mensaje: "Mira www.sunedu.gob.pe" }), PERMISOS).fallos[0], /V4/);
  assert.match(validarTurno(salida({ mensaje: "Mira minedu.gob.pe" }), PERMISOS).fallos[0], /V4/);
});

test("V5–V7: notas inválidas se descartan sin reintento", () => {
  const notas = [
    { tipo: "motivo_carrera", carrera_id: "c-der", resumen: "Te gusta debatir y defender a la gente", cita: "me gusta debatir" },
    { tipo: "motivo_carrera", carrera_id: "c-der", resumen: "Te gusta ganar", cita: "quiero ganar mucho" }, // V5
    { tipo: "motivo_carrera", carrera_id: "c-med", resumen: "Te gusta debatir", cita: "debatir" }, // V6
    { tipo: "lugar", departamento: "15", valor: "lo_pensaria", resumen: "Una vez al mes te parece poco", cita: "una vez al mes es poco" },
    { tipo: "lugar", departamento: "15", valor: "tal_vez", resumen: "Lo dudas", cita: "es poco" }, // V6 valor
    { tipo: "eje", eje: "personas", valor: "personas_ok", resumen: "Te ves defendiendo a 3 personas", cita: "defender a la gente" }, // V7
    { tipo: "porque", tarjeta_id: "t-1", resumen: "Te gusta debatir", cita: "Debatir" },
    { tipo: "presion", presion: "dinero", resumen: "Te preocupa", cita: "es poco" }, // V6 no marcada
  ];
  const r = validarTurno(salida({ notas }), PERMISOS);
  assert.deepEqual(r.fallos, []);
  assert.deepEqual(r.salida.notas.map((n) => `${n.tipo}:${n.carrera_id ?? n.departamento ?? n.tarjeta_id}`), [
    "motivo_carrera:c-der",
    "lugar:15",
    "porque:t-1",
  ]);
  assert.deepEqual(r.descartadas.map((d) => d.motivo.slice(0, 2)), ["V5", "V6", "V6", "V7", "V6"]);
});

test("V8: con alerta de bienestar no se registran notas", () => {
  const notas = [{ tipo: "motivo_carrera", carrera_id: "c-der", resumen: "Te gusta debatir", cita: "debatir" }];
  const r = validarTurno(salida({ alerta_bienestar: true, notas }), PERMISOS);
  assert.equal(r.salida.alerta_bienestar, true);
  assert.deepEqual(r.salida.notas, []);
});

test("sugerencias: solo candidatas, sin repetir, sin cifras y entre 2 y 3", () => {
  const ok = validarSugerencias({ sugerencias: [{ carrera_id: "a", razon: "Dijiste que te gusta ayudar." }, { carrera_id: "b", razon: "Te entusiasmó investigar." }] }, ["a", "b", "c"]);
  assert.deepEqual(ok.fallos, []);
  assert.deepEqual(ok.sugeridas.map((s) => [s.carrera_id, s.origen]), [["a", "ia"], ["b", "ia"]]);
  const mal = validarSugerencias({ sugerencias: [{ carrera_id: "x", razon: "Bien" }, { carrera_id: "a", razon: "Gana 5000" }, { carrera_id: "b", razon: "Ok" }] }, ["a", "b"]);
  assert.deepEqual(mal.fallos.map((f) => f.slice(0, 2)), ["V2", "V3", "V1"]);
  assert.deepEqual(mal.sugeridas, []);
  // Con una sola candidata basta con una.
  assert.deepEqual(validarSugerencias({ sugerencias: [{ carrera_id: "a", razon: "Te gusta" }] }, ["a"]).fallos, []);
  assert.match(validarSugerencias({}, ["a"]).fallos[0], /V1/);
});

test("fase 4: la nota eleccion solo vale para su primera opción", () => {
  const p = { ...PERMISOS, eleccion: "c-der" };
  const notas = [
    { tipo: "eleccion", carrera_id: "c-der", resumen: "Te gusta defender a la gente", cita: "defender a la gente" },
    { tipo: "eleccion", carrera_id: "c-otra", resumen: "Te gusta debatir", cita: "debatir" },
  ];
  const r = validarTurno(salida({ notas }), p);
  assert.deepEqual(r.salida.notas.map((n) => n.carrera_id), ["c-der"]);
  assert.match(r.descartadas[0].motivo, /primera opción/);
  // Sin primera opción elegida, ninguna.
  assert.deepEqual(validarTurno(salida({ notas }), { ...PERMISOS, eleccion: null }).salida.notas, []);
});
