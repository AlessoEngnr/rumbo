// Tests de src/lib/guia-plan.ts (fase 5 · Tu plan) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRONABEC, pasosDelPlan } from "../src/lib/guia-plan.ts";

const oferta = (cambios = {}) => ({
  oferta_id: "o1", universidad: "Universidad Nacional de Trujillo", siglas: "UNT", gestion: "publica", departamento: "13",
  enlace: "https://www.unitru.edu.pe", modalidad: "presencial", duracion: "6 años", pension: null, admision: null, ...cambios,
});

test("pública: admisión y gratuidad; financiamiento siempre", () => {
  const p = pasosDelPlan({ carrera: "Derecho", oferta: oferta(), planB: null, presiones: [], lejos: null });
  assert.deepEqual(p.map((x) => x.id), ["admision", "costo", "financiamiento"]);
  assert.match(p[0].texto, /UNT/);
  assert.match(p[0].texto, /formas de ingreso/);
  assert.match(p[1].texto, /gratuita por ley/);
  assert.equal(p[2].url, PRONABEC);
});

test("privada con pensión y admisión verificadas, lejos, presiones y plan B", () => {
  const p = pasosDelPlan({
    carrera: "Derecho",
    oferta: oferta({ gestion: "privada", siglas: "UTP", pension: "S/ 3050 por ciclo", admision: "Examen o tercio superior" }),
    planB: { carrera: "Psicología", oferta: null },
    presiones: ["dinero", "familia"],
    lejos: "Lo viable sería visitarlos más o menos una vez al mes.",
  });
  assert.deepEqual(p.map((x) => x.id), ["admision", "costo", "financiamiento", "mudanza", "familia", "plan_b"]);
  assert.match(p[0].texto, /Formas de ingresar: Examen o tercio superior/);
  assert.match(p[1].texto, /S\/ 3050 por ciclo/);
  assert.match(p[2].texto, /^Como te preocupa el dinero/);
  assert.match(p[5].texto, /Psicología/);
});

test("sin universidad o sin primera opción", () => {
  assert.equal(pasosDelPlan({ carrera: "Derecho", oferta: null, planB: null, presiones: [], lejos: null })[0].id, "universidad");
  assert.equal(pasosDelPlan({ carrera: null, oferta: null, planB: null, presiones: [], lejos: null })[0].id, "elegir");
  // Privada sin pensión verificada: pide la escala.
  const p = pasosDelPlan({ carrera: "Derecho", oferta: oferta({ gestion: "privada" }), planB: null, presiones: [], lejos: null });
  assert.match(p[1].texto, /escala de pensiones/);
});
