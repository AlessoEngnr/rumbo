// Tests de src/lib/guia-puntaje.ts (HU10, sección 6 de docs/guia-ia.md) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { AJUSTE_MAX, AJUSTE_MIN, ajusteFamilia, puntosEje, rankingFinal } from "../src/lib/guia-puntaje.ts";

const MED = "c-med";
const ENF = "c-enf";
const DER = "c-der";
const familiaDeCarrera = { [MED]: "sal", [ENF]: "sal", [DER]: "der" };

// Perfil de Salud definido en estudios y horario; mixto en lugar. Derecho: autonomía y estudios opuestos.
const perfiles = {
  sal: { estudios: "largos_ok", horario: "variable_ok", lugar: "mixto" },
  der: { estudios: "cortos", autonomia: "decidir_solo" },
};

let reloj = 0;
const hora = () => new Date(Date.UTC(2026, 10, 5, 12, 0, reloj++)).toISOString();
const reaccion = (tarjeta, carrera, valor, extra = {}) => ({
  tipo: "reaccion", tarjeta_id: tarjeta, carrera_id: carrera, valor, activa: true, created_at: hora(), ...extra,
});
const eje = (e, valor, extra = {}) => ({ tipo: "eje", eje: e, valor, activa: true, created_at: hora(), ...extra });
const entrada = (notas) => ({ notas, familiaDeCarrera, perfiles });

test("reacciones: entusiasma +5, aceptaría 0, desanimaría −8, para la familia de su carrera", () => {
  const e = entrada([reaccion("t1", MED, "entusiasma"), reaccion("t2", ENF, "aceptaria"), reaccion("t3", DER, "desanimaria")]);
  assert.equal(ajusteFamilia("sal", e).ajuste, 5);
  assert.equal(ajusteFamilia("der", e).ajuste, -8);
  assert.equal(ajusteFamilia("ing", e).ajuste, 0);
  assert.deepEqual(
    ajusteFamilia("sal", e).detalle.map((d) => [d.tarjeta_id, d.puntos]),
    [["t1", 5], ["t2", 0]],
  );
});

test("ajuste acotado: nunca sube de +10 ni baja de −15", () => {
  const muchas = (valor, carrera) => Array.from({ length: 5 }, (_, i) => reaccion(`t${valor}${i}`, carrera, valor));
  const arriba = ajusteFamilia("sal", entrada(muchas("entusiasma", MED)));
  assert.equal(arriba.bruto, 25);
  assert.equal(arriba.ajuste, AJUSTE_MAX);
  const abajo = ajusteFamilia("der", entrada(muchas("desanimaria", DER)));
  assert.equal(abajo.bruto, -40);
  assert.equal(abajo.ajuste, AJUSTE_MIN);
  assert.equal(AJUSTE_MAX, 10);
  assert.equal(AJUSTE_MIN, -15);
});

test("última reacción por tarjeta: si hubiera dos activas, manda la más reciente", () => {
  const e = entrada([reaccion("t1", MED, "desanimaria"), reaccion("t1", MED, "entusiasma")]);
  assert.equal(ajusteFamilia("sal", e).ajuste, 5);
  assert.equal(ajusteFamilia("sal", e).detalle.length, 1);
});

test("reacción editada: la versión inactiva no cuenta, la nueva sí", () => {
  const e = entrada([
    reaccion("t1", MED, "entusiasma", { activa: false }),
    reaccion("t1", MED, "desanimaria"), // origen 'participante', reemplaza a la anterior
  ]);
  assert.equal(ajusteFamilia("sal", e).ajuste, -8);
});

test("ejes: igual al perfil +2, polo opuesto −2, para todas las familias con perfil", () => {
  const e = entrada([eje("estudios", "largos_ok")]);
  assert.equal(ajusteFamilia("sal", e).ajuste, 2);
  assert.equal(ajusteFamilia("der", e).ajuste, -2);
  // Sin perfil para ese eje (o sin perfil) no cuenta.
  assert.equal(ajusteFamilia("ing", e).ajuste, 0);
  assert.deepEqual(ajusteFamilia("ing", e).detalle, []);
});

test("eje corregido: cuenta solo la versión activa", () => {
  const e = entrada([eje("estudios", "cortos", { activa: false }), eje("estudios", "largos_ok", { origen: "participante" })]);
  assert.equal(ajusteFamilia("sal", e).ajuste, 2);
  assert.equal(ajusteFamilia("der", e).ajuste, -2);
});

test("sin_preferencia vale 0 para todas las familias", () => {
  const e = entrada([eje("estudios", "sin_preferencia"), eje("horario", "sin_preferencia")]);
  assert.equal(ajusteFamilia("sal", e).ajuste, 0);
  assert.equal(ajusteFamilia("der", e).ajuste, 0);
  assert.equal(puntosEje("estudios", "sin_preferencia", "cortos"), 0);
});

test("perfil mixto vale 0, con cualquier valor del alumno", () => {
  for (const v of ["cerca_familia", "dispuesto_mudarse"]) {
    const r = ajusteFamilia("sal", entrada([eje("lugar", v)]));
    assert.equal(r.ajuste, 0, v);
    assert.deepEqual(r.detalle, [{ tipo: "eje", eje: "lugar", valor: v, perfil: "mixto", puntos: 0 }]);
  }
});

test("las notas lugar, motivo_carrera y presion (y el texto del porqué) no mueven el puntaje", () => {
  const ruido = [
    { tipo: "lugar", departamento: "15", valor: "no_me_iria", activa: true, created_at: hora() },
    { tipo: "motivo_carrera", carrera_id: MED, valor: null, resumen: "Quieres ayudar", activa: true, created_at: hora() },
    { tipo: "presion", presion: "familia", valor: null, activa: true, created_at: hora() },
  ];
  for (const f of ["sal", "der", "ing"]) assert.equal(ajusteFamilia(f, entrada(ruido)).ajuste, 0, f);
  // El porqué crea otra versión con el mismo valor: el puntaje no cambia.
  const sinPorque = ajusteFamilia("sal", entrada([reaccion("t1", MED, "entusiasma")])).ajuste;
  const conPorque = ajusteFamilia("sal", entrada([
    reaccion("t1", MED, "entusiasma", { activa: false }),
    reaccion("t1", MED, "entusiasma", { resumen: "Te imaginas haciéndolo" }),
  ])).ajuste;
  assert.equal(conPorque, sinPorque);
});

test("una reacción de una carrera sin familia no suma a nadie", () => {
  const e = { notas: [reaccion("t1", "c-sin", "entusiasma")], familiaDeCarrera: { "c-sin": null }, perfiles };
  assert.equal(ajusteFamilia("sal", e).ajuste, 0);
});

test("rankingFinal: base + ajuste, con el mismo desempate que rankingFamilias", () => {
  const base = [
    { id: "der", nombre: "Derecho", orden: 6, afinidad: 70 },
    { id: "sal", nombre: "Salud", orden: 2, afinidad: 65 },
    { id: "ing", nombre: "Ingeniería", orden: 1, afinidad: 65 },
  ];
  const r = rankingFinal(base, entrada([reaccion("t1", MED, "entusiasma"), reaccion("t2", DER, "desanimaria")]));
  assert.deepEqual(r.map((f) => [f.id, f.base, f.ajuste, f.final]), [
    ["sal", 65, 5, 70],
    ["ing", 65, 0, 65],
    ["der", 70, -8, 62],
  ]);
  assert.equal(r[0].nombre, "Salud"); // conserva las columnas de la familia
  assert.equal(r[0].detalle[0].tipo, "reaccion");

  // Empate en el final → manda familia_carrera.orden (ing = 1 antes que sal = 2).
  const empate = rankingFinal(base, entrada([]));
  assert.deepEqual(empate.map((f) => f.id), ["der", "ing", "sal"]);
  const empate2 = rankingFinal(base, entrada([reaccion("t2", DER, "desanimaria")]));
  assert.deepEqual(empate2.map((f) => f.id), ["ing", "sal", "der"]);
});
