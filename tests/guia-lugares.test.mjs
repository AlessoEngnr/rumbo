// Tests de src/lib/guia-lugares.ts (HU10, sección 2.3) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { FRECUENCIA, frecuenciaVisitas, horasTexto, mismaCiudad } from "../src/lib/guia-lugares.ts";

// Otuzco (1306) → La Libertad (13): otra provincia, mismo departamento.
const t = (horas, extra = {}) => ({
  origen_provincia: "1306", destino_departamento: "13", km: horas == null ? null : horas * 50, horas, sin_ruta: false, ...extra,
});
const SIN_RUTA = { origen_provincia: "1601", destino_departamento: "15", km: null, horas: null, sin_ruta: true };
const MISMA_CIUDAD = { origen_provincia: "1301", destino_departamento: "13", km: 0, horas: 0, sin_ruta: false };

test("frecuencia: hasta 1,5 h inclusive → seguir viviendo en casa", () => {
  for (const h of [0.2, 1, 1.5]) assert.equal(frecuenciaVisitas(t(h)), FRECUENCIA.casa, `${h} h`);
});

test("frecuencia: más de 1,5 h y hasta 4 h → casi todos los fines de semana", () => {
  for (const h of [1.51, 3, 4]) assert.equal(frecuenciaVisitas(t(h)), FRECUENCIA.finesDeSemana, `${h} h`);
});

test("frecuencia: más de 4 h y hasta 8 h → cada dos o tres semanas", () => {
  for (const h of [4.01, 6, 8]) assert.equal(frecuenciaVisitas(t(h)), FRECUENCIA.dosTresSemanas, `${h} h`);
});

test("frecuencia: más de 8 h y hasta 14 h → una vez al mes", () => {
  for (const h of [8.01, 11, 14]) assert.equal(frecuenciaVisitas(t(h)), FRECUENCIA.mensual, `${h} h`);
});

test("frecuencia: más de 14 h → feriados largos y fin de ciclo", () => {
  for (const h of [14.01, 20, 40]) assert.equal(frecuenciaVisitas(t(h)), FRECUENCIA.feriados, `${h} h`);
});

test("frecuencia: sin ruta → avión o río, en vacaciones", () => {
  assert.equal(frecuenciaVisitas(SIN_RUTA), FRECUENCIA.sinRuta);
  assert.equal(
    FRECUENCIA.sinRuta,
    "No hay carretera directa: el viaje es en avión o por río. Lo realista sería verlos en vacaciones.",
  );
  // Sin horas aunque no esté marcado: no se inventa una frecuencia.
  assert.equal(frecuenciaVisitas(t(null)), FRECUENCIA.sinRuta);
});

test("frecuencia: misma ciudad → seguir viviendo en casa", () => {
  assert.equal(frecuenciaVisitas(MISMA_CIUDAD), FRECUENCIA.casa);
});

test("horasTexto: casos de la sección 2.3", () => {
  assert.equal(horasTexto(t(11)), "≈ 11 h por carretera");
  assert.equal(horasTexto(SIN_RUTA), "Sin carretera directa");
  assert.equal(horasTexto(MISMA_CIUDAD), "En tu misma ciudad");
});

test("horasTexto: en los bordes de la regla el texto no contradice la frecuencia", () => {
  assert.equal(horasTexto(t(1.5)), "≈ 1,5 h por carretera");
  assert.equal(horasTexto(t(4)), "≈ 4 h por carretera");
  assert.equal(horasTexto(t(8)), "≈ 8 h por carretera");
  assert.equal(horasTexto(t(14)), "≈ 14 h por carretera");
  // Apenas pasado el borde, el texto ya muestra el tramo siguiente.
  assert.equal(horasTexto(t(1.51)), "≈ 2 h por carretera");
  assert.equal(horasTexto(t(4.01)), "≈ 4,5 h por carretera");
  assert.equal(horasTexto(t(8.01)), "≈ 8,5 h por carretera");
  assert.equal(horasTexto(t(14.01)), "más de 14 h por carretera");
  // Ruido de coma flotante no sube de tramo.
  assert.equal(horasTexto(t(4.0000000001)), "≈ 4 h por carretera");
});

test("horasTexto: menos de 1 h en minutos; de 1 a 10 h en medias horas; de 10 a 14 h en horas", () => {
  assert.equal(horasTexto(t(0.01)), "≈ 5 min por carretera");
  assert.equal(horasTexto(t(0.6)), "≈ 40 min por carretera");
  assert.equal(horasTexto(t(0.99)), "≈ 1 h por carretera");
  assert.equal(horasTexto(t(2.2)), "≈ 2,5 h por carretera");
  assert.equal(horasTexto(t(9.8)), "≈ 10 h por carretera");
  assert.equal(horasTexto(t(10.2)), "≈ 11 h por carretera");
});

test("horasTexto: más de 14 h no muestra la cifra", () => {
  assert.equal(horasTexto(t(13.6)), "≈ 14 h por carretera");
  assert.equal(horasTexto(t(14)), "≈ 14 h por carretera");
  for (const h of [14.01, 14.5, 20, 45.9]) assert.equal(horasTexto(t(h)), "más de 14 h por carretera", `${h} h`);
  // Ruido de coma flotante en el borde no lo empuja al tramo siguiente.
  assert.equal(horasTexto(t(14.0000000001)), "≈ 14 h por carretera");
});

test("mismaCiudad: solo la provincia 01 con su propio departamento", () => {
  assert.equal(mismaCiudad({ origen_provincia: "1301", destino_departamento: "13" }), true);
  assert.equal(mismaCiudad({ origen_provincia: "1306", destino_departamento: "13" }), false);
  assert.equal(mismaCiudad({ origen_provincia: "1501", destino_departamento: "07" }), false);
});
