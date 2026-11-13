// Tests de src/lib/guia-agenda.ts (HU10, secciones 3, 4 y 8 de docs/guia-ia.md) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  candidatasFinalistas,
  ejeDelFoco,
  ejesDeFocos,
  finalistasVigentes,
  focosFase3,
  focoVigente,
  pendientesFase3,
  pendientesFase4,
  pendientesFase5,
  focosFase2,
  lugaresDeBusqueda,
  pendientesFase1,
  pendientesFoco,
  progresoFoco,
  puedeAvanzar,
  siguientePendiente,
  tarjetasDelFoco,
} from "../src/lib/guia-agenda.ts";
import { ajusteFamilia } from "../src/lib/guia-puntaje.ts";

// Otuzco (1306, La Libertad). Lugares: La Libertad (13), Lima (15), Loreto (16).
const OTUZCO = "1306";
const tray = (destino, horas, extra = {}) => ({
  origen_provincia: OTUZCO, destino_departamento: destino, km: horas == null ? null : horas * 50, horas, sin_ruta: false, ...extra,
});
const TRAYECTOS = {
  "13": tray("13", 1), // a 1 h: no pide lejanía
  "15": tray("15", 11), // a 11 h: sí
  "16": tray("16", null, { km: null, sin_ruta: true }), // sin ruta: sí
};

const MED = "c-med";
const DER = "c-der";
const ENF = "c-enf"; // sin tarjetas propias → usa las de su familia
const ARQ = "c-arq";
const FAMILIA = { [MED]: "sal", [DER]: "der", [ENF]: "sal", [ARQ]: "art" };

const tarjeta = (id, carrera, familia, orden, tipo = orden % 2 ? "duro" : "engancha") => ({
  id, carrera_id: carrera, familia_id: familia, orden, tipo, activa: true,
});
// Medicina tiene 6 tarjetas; Derecho, 2; Salud tiene 2 de familia (carrera_id null).
const TARJETAS = [
  ...[1, 2, 3, 4, 5, 6].map((o) => tarjeta(`med-${o}`, MED, "sal", o)),
  tarjeta("der-1", DER, "der", 1),
  tarjeta("der-2", DER, "der", 2),
  tarjeta("sal-f2", null, "sal", 2),
  tarjeta("sal-f1", null, "sal", 1),
];
const PERFILES = {
  sal: { estudios: "largos_ok", ingresos: "mixto", horario: "variable_ok" },
  der: { estudios: "mixto", personas: "personas_ok" },
  art: {},
};

function estado(cambios = {}) {
  return {
    fase: 1,
    residencia_provincia: OTUZCO,
    lugares_estudio: ["13"],
    lugares_no_sabe: false,
    carreras_en_mente: [],
    no_sabe_carreras: false,
    presiones: [],
    foco_actual: null,
    notas: [],
    trayectos: TRAYECTOS,
    familiaDeCarrera: FAMILIA,
    familiaTop1Test: "sal",
    carrerasTop1EnLugares: [MED, ENF],
    tarjetas: TARJETAS,
    perfiles: PERFILES,
    sugeridas: [],
    finalistas: [],
    prioridades: [],
    eleccion: null,
    plan_b: null,
    universidad: null,
    primer_paso: null,
    ofertasEleccion: [],
    ...cambios,
  };
}

const nota = (tipo, campos) => ({ tipo, activa: true, resumen: "Algo que dijiste", ...campos });
const lugar = (d, valor = "lo_pensaria") => nota("lugar", { departamento: d, valor });
const motivo = (c) => nota("motivo_carrera", { carrera_id: c });
const presion = (p) => nota("presion", { presion: p });
const reaccion = (t, c, valor = "entusiasma", resumen = null) => nota("reaccion", { tarjeta_id: t, carrera_id: c, valor, resumen });
const eje = (e, valor) => nota("eje", { eje: e, valor });
// Etiqueta corta de cada pendiente: tipo + su objeto (en los del foco, la tarjeta; el eje va solo).
const tipos = (lista) =>
  lista.map((p) => p.tipo + (p.tipo === "eje" ? "" : (p.departamento ?? p.tarjeta_id ?? p.carrera_id ?? p.presion ?? "")));

// ---------------------------------------------------------------------
// Fase 1
// ---------------------------------------------------------------------

test("fase 1: pendientes en el orden de la sección 3", () => {
  const e = estado({
    lugares_estudio: ["15", "13"],
    carreras_en_mente: [DER, MED],
    presiones: ["dinero", "nada", "familia"],
  });
  assert.deepEqual(tipos(pendientesFase1(e)), [
    "residencia", "lugares", "lejania15", "elegir", `motivo${DER}`, `motivo${MED}`, "presiondinero", "presionfamilia",
  ]);
  assert.deepEqual(siguientePendiente(e), { tipo: "lejania", departamento: "15" });
});

test("fase 1: sin residencia, lo primero es la residencia", () => {
  const e = estado({ residencia_provincia: null, lugares_estudio: [], trayectos: {} });
  assert.deepEqual(siguientePendiente(e), { tipo: "residencia" });
  assert.deepEqual(lugaresDeBusqueda(e), []);
});

test("lejanía: un lugar a 1 h no la pide; uno a 11 h sí; uno sin ruta sí", () => {
  const e = estado({ lugares_estudio: ["13", "15", "16"] });
  const lejanias = pendientesFase1(e).filter((p) => p.tipo === "lejania").map((p) => p.departamento);
  assert.deepEqual(lejanias, ["15", "16"]);
  // Con la nota lugar de Lima, sigue Loreto.
  const e2 = estado({ lugares_estudio: ["13", "15", "16"], notas: [lugar("15")] });
  assert.deepEqual(siguientePendiente(e2), { tipo: "lejania", departamento: "16" });
});

test("lejanía: la misma ciudad no la pide aunque falte el trayecto de otro lugar", () => {
  const e = estado({
    residencia_provincia: "1301",
    lugares_estudio: ["13", "20"],
    trayectos: { "13": { origen_provincia: "1301", destino_departamento: "13", km: 0, horas: 0, sin_ruta: false } },
  });
  assert.equal(pendientesFase1(e).some((p) => p.tipo === "lejania"), false);
});

test("un lugar quitado deja de pedirse (y su nota ya no cuenta)", () => {
  const con = estado({ lugares_estudio: ["15"] });
  assert.ok(pendientesFase1(con).some((p) => p.tipo === "lejania" && p.departamento === "15"));
  // Quitar Lima: el servidor desactiva su nota; aunque quedara activa, no se pide ni cuenta.
  const sin = estado({ lugares_estudio: ["13"], notas: [lugar("15")] });
  assert.equal(pendientesFase1(sin).some((p) => p.tipo === "lejania"), false);
});

test("«Todavía no sé» en lugares: cumple el pendiente y se busca en el departamento de residencia", () => {
  const e = estado({ lugares_estudio: [], lugares_no_sabe: true });
  const p = pendientesFase1(e);
  assert.equal(p.find((x) => x.tipo === "lugares").ok, true);
  assert.equal(p.some((x) => x.tipo === "lejania"), false);
  assert.deepEqual(lugaresDeBusqueda(e), ["13"]);
  assert.deepEqual(siguientePendiente(e), { tipo: "elegir" });
  // Con lugares, se busca en ellos.
  assert.deepEqual(lugaresDeBusqueda(estado({ lugares_estudio: ["15", "16"] })), ["15", "16"]);
});

test("«Todavía no sé» en carreras: cumple elegir, sin motivos, y el foco sale de la familia n.º 1", () => {
  const e = estado({ no_sabe_carreras: true });
  const p = pendientesFase1(e);
  assert.equal(p.find((x) => x.tipo === "elegir").ok, true);
  assert.equal(p.some((x) => x.tipo === "motivo"), false);
  assert.deepEqual(siguientePendiente(e), { tipo: "listo1" });
  assert.deepEqual(puedeAvanzar(1, e), { ok: true, faltan: [] });
  assert.deepEqual(focosFase2(e), [MED]);
});

test("motivos y presiones: «Prefiero no decirlo» vale; «Nada en especial» no se pregunta", () => {
  const e = estado({
    carreras_en_mente: [DER],
    presiones: ["nada", "puntaje"],
    notas: [motivo(DER), { ...presion("puntaje"), resumen: "Prefirió no decirlo" }],
  });
  assert.deepEqual(puedeAvanzar(1, e), { ok: true, faltan: [] });
});

test("puedeAvanzar(1) con faltantes los devuelve en orden y sin ok", () => {
  const e = estado({ lugares_estudio: ["15"], carreras_en_mente: [DER], presiones: ["familia"], notas: [motivo(DER)] });
  const r = puedeAvanzar(1, e);
  assert.equal(r.ok, false);
  assert.deepEqual(r.faltan, [
    { tipo: "lejania", departamento: "15" },
    { tipo: "presion", presion: "familia" },
  ]);
});

// ---------------------------------------------------------------------
// Fase 2
// ---------------------------------------------------------------------

const fase2 = (cambios = {}) => estado({ fase: 2, carreras_en_mente: [DER], notas: [motivo(DER)], ...cambios });

test("focos: carreras en mente + la primera de la familia n.º 1 del test ofertada en los lugares", () => {
  assert.deepEqual(focosFase2(fase2()), [DER, MED]);
  // Si la primera ya está en mente, no se repite.
  assert.deepEqual(focosFase2(fase2({ carreras_en_mente: [DER, ARQ], familiaTop1Test: "art", carrerasTop1EnLugares: [ARQ] })), [DER, ARQ]);
  // Sin carreras de esa familia en los lugares, no se agrega nada.
  assert.deepEqual(focosFase2(fase2({ carrerasTop1EnLugares: [] })), [DER]);
});

test("focos: si la familia del test ya está representada, no se agrega otra carrera", () => {
  assert.deepEqual(focosFase2(fase2({ carreras_en_mente: [DER, ENF], notas: [] })), [DER, ENF]);
});

test("foco con tarjetas de familia cuando la carrera no tiene propias", () => {
  const e = fase2({ carreras_en_mente: [ENF] });
  assert.deepEqual(tarjetasDelFoco(ENF, e).map((t) => t.id), ["sal-f1", "sal-f2"]);
  assert.deepEqual(tipos(pendientesFoco(ENF, e)).slice(0, 4), ["reaccionsal-f1", "porquesal-f1", "reaccionsal-f2", "porquesal-f2"]);
  // Una carrera con tarjetas propias no mezcla las de su familia.
  assert.deepEqual(tarjetasDelFoco(MED, e).map((t) => t.id), ["med-1", "med-2", "med-3", "med-4", "med-5", "med-6"]);
  // Sin propias ni de familia: sin tarjetas, solo el eje.
  assert.deepEqual(tipos(pendientesFoco(ARQ, fase2({ carreras_en_mente: [ARQ] }))), ["eje"]);
});

test("agenda del foco: reacción → porqué por tarjeta → eje → otro foco → listo2", () => {
  let notas = [motivo(DER)];
  const e = () => fase2({ notas, foco_actual: DER });
  assert.deepEqual(siguientePendiente(e()), { tipo: "reaccion", carrera_id: DER, tarjeta_id: "der-1" });
  notas = [...notas, reaccion("der-1", DER, "desanimaria")];
  assert.deepEqual(siguientePendiente(e()), { tipo: "porque", carrera_id: DER, tarjeta_id: "der-1" });
  notas = [...notas.filter((n) => n.tarjeta_id !== "der-1"), reaccion("der-1", DER, "desanimaria", "Te aburriría"),
    reaccion("der-2", DER, "aceptaria", "Lo harías")];
  assert.deepEqual(siguientePendiente(e()), { tipo: "eje", carrera_id: DER, eje: "personas" });
  notas = [...notas, eje("personas", "datos_cosas")];
  assert.deepEqual(siguientePendiente(e()), { tipo: "otro_foco", carrera_id: MED });
  // El eje del foco no cambia después de responderlo: el foco queda completo.
  assert.equal(ejeDelFoco(DER, e()), "personas");
  assert.deepEqual(progresoFoco(DER, e()), { hechos: 5, total: 5 });
});

test("eje del foco: primer polo definido de su familia no tomado por otro foco; mixto se salta", () => {
  // Derecho: estudios es mixto → personas. Medicina (Salud): estudios.
  const e = fase2();
  assert.equal(ejeDelFoco(DER, e), "personas");
  assert.equal(ejeDelFoco(MED, e), "estudios");
  // Dos carreras de Salud: la segunda toma el siguiente polo (horario; ingresos es mixto).
  const dos = fase2({ carreras_en_mente: [MED, ENF] });
  assert.equal(ejeDelFoco(MED, dos), "estudios");
  assert.equal(ejeDelFoco(ENF, dos), "horario");
  // Familia sin perfil: el primero libre.
  assert.equal(ejeDelFoco(ARQ, fase2({ carreras_en_mente: [MED, ARQ] })), "ingresos");
  assert.equal(ejeDelFoco("c-no-es-foco", e), null);
});

test("eje lugar: una nota lugar no lo responde; solo una nota eje", () => {
  const e = fase2({
    carreras_en_mente: [ARQ],
    perfiles: { art: { lugar: "dispuesto_mudarse" } },
    familiaTop1Test: "art",
    notas: [motivo(ARQ), lugar("15", "me_animo")],
  });
  assert.equal(ejeDelFoco(ARQ, e), "lugar");
  assert.deepEqual(siguientePendiente(e), { tipo: "eje", carrera_id: ARQ, eje: "lugar" });
  const respondido = { ...e, notas: [...e.notas, eje("lugar", "dispuesto_mudarse")] };
  assert.deepEqual(siguientePendiente(respondido), { tipo: "listo2" });
});

test("foco_actual que ya no es foco: se usa el primero", () => {
  const e = fase2({ foco_actual: "c-quitada" });
  assert.deepEqual(siguientePendiente(e), { tipo: "reaccion", carrera_id: DER, tarjeta_id: "der-1" });
});

// Medicina en foco con sus 6 tarjetas, todo lo demás completo.
function medicinaLista(extra = []) {
  return fase2({
    carreras_en_mente: [MED],
    notas: [
      motivo(MED),
      reaccion("med-1", MED, "aceptaria", "Lo harías"),
      reaccion("med-2", MED, "aceptaria", "No te encanta, pero lo harías"),
      eje("estudios", "sin_preferencia"),
      ...extra,
    ],
  });
}

test("6 tarjetas: solo las 2 primeras son obligatorias; se puede avanzar sin las otras 4", () => {
  const e = medicinaLista();
  assert.equal(tarjetasDelFoco(MED, e).length, 6);
  assert.deepEqual(tipos(pendientesFoco(MED, e)), ["reaccionmed-1", "porquemed-1", "reaccionmed-2", "porquemed-2", "eje"]);
  assert.deepEqual(progresoFoco(MED, e), { hechos: 5, total: 5 });
  assert.deepEqual(siguientePendiente(e), { tipo: "listo2" });
  assert.deepEqual(puedeAvanzar(2, e), { ok: true, faltan: [] });
});

test("reacción a la tarjeta 4: suma al puntaje pero no cambia el avance", () => {
  const antes = medicinaLista();
  const despues = medicinaLista([reaccion("med-4", MED, "entusiasma")]); // sin porqué: no se pide
  assert.deepEqual(progresoFoco(MED, despues), progresoFoco(MED, antes));
  assert.deepEqual(puedeAvanzar(2, despues), puedeAvanzar(2, antes));
  assert.deepEqual(siguientePendiente(despues), { tipo: "listo2" });
  const puntaje = (e) => ajusteFamilia("sal", { notas: e.notas.map((n) => ({ ...n, created_at: "2026-11-05T12:00:00Z" })), familiaDeCarrera: FAMILIA, perfiles: PERFILES }).ajuste;
  assert.equal(puntaje(despues) - puntaje(antes), 5);
});

test("puedeAvanzar(2) con faltantes: lista los de cada foco (y los de la fase 1 si volvió a cambiar algo)", () => {
  const e = fase2({ notas: [motivo(DER), reaccion("der-1", DER, "entusiasma")] });
  const r = puedeAvanzar(2, e);
  assert.equal(r.ok, false);
  assert.deepEqual(r.faltan.slice(0, 2), [
    { tipo: "porque", carrera_id: DER, tarjeta_id: "der-1" },
    { tipo: "reaccion", carrera_id: DER, tarjeta_id: "der-2" },
  ]);
  assert.ok(r.faltan.some((x) => x.carrera_id === MED && x.tipo === "eje"));
  // Agregó Lima en la fase 1 y no dijo cómo se siente: también falta.
  const r2 = puedeAvanzar(2, { ...e, lugares_estudio: ["13", "15"] });
  assert.deepEqual(r2.faltan[0], { tipo: "lejania", departamento: "15" });
});

test("una tarjeta de familia compartida por dos focos se reacciona una sola vez", () => {
  // Enfermería y Nutrición (ambas de Salud, sin tarjetas propias) comparten sal-f1 y sal-f2.
  const NUT = "c-nut";
  const e = fase2({
    carreras_en_mente: [ENF, NUT],
    familiaDeCarrera: { ...FAMILIA, [NUT]: "sal" },
    notas: [reaccion("sal-f1", ENF, "entusiasma", "Te gusta")],
  });
  assert.equal(pendientesFoco(NUT, e).find((p) => p.tarjeta_id === "sal-f1" && p.tipo === "reaccion").ok, true);
});

// ---------------------------------------------------------------------
// Fase 3 · Abre y elige
// ---------------------------------------------------------------------

// Fase 2 completa con Derecho (en mente) y Medicina (de la familia n.º 1 del test).
const NOTAS_FASE2 = [
  motivo(DER),
  reaccion("der-1", DER, "entusiasma", "Te gusta"),
  reaccion("der-2", DER, "aceptaria", "Lo harías"),
  eje("personas", "personas_ok"),
  reaccion("med-1", MED, "desanimaria", "Es mucho"),
  reaccion("med-2", MED, "aceptaria", "Normal"),
  eje("estudios", "largos_ok"),
];
const fase3 = (cambios = {}) => fase2({ fase: 3, notas: NOTAS_FASE2, sugeridas: [ENF, ARQ], ...cambios });

test("fase 3: los focos son las sugeridas que no se revisaron en la fase 2", () => {
  assert.deepEqual(focosFase3(fase3()), [ENF, ARQ]);
  // Una sugerida que ya es foco de la fase 2 no se repite.
  assert.deepEqual(focosFase3(fase3({ sugeridas: [MED, ARQ] })), [ARQ]);
  assert.deepEqual(focoVigente(fase3()), ENF);
  assert.deepEqual(focoVigente(fase3({ foco_actual: ARQ })), ARQ);
  // Un foco de la fase 2 no es el vigente en la fase 3.
  assert.deepEqual(focoVigente(fase3({ foco_actual: DER })), ENF);
});

test("fase 3: los ejes de la fase 2 no cambian al sumar las sugeridas", () => {
  const ejes2 = ejesDeFocos(fase2({ notas: NOTAS_FASE2 }));
  const ejes3 = ejesDeFocos(fase3());
  assert.equal(ejes3[DER], ejes2[DER]);
  assert.equal(ejes3[MED], ejes2[MED]);
  // Enfermería (Salud) toma el siguiente eje con polo de su familia; Arquitectura, el primero libre.
  assert.equal(ejes3[ENF], "horario");
  assert.equal(ejes3[ARQ], "ingresos");
});

test("fase 3: agenda de las sugeridas → otro foco → finalistas → listo3", () => {
  let e = fase3();
  assert.deepEqual(siguientePendiente(e), { tipo: "reaccion", carrera_id: ENF, tarjeta_id: "sal-f1" });
  e = fase3({
    notas: [...NOTAS_FASE2, reaccion("sal-f1", ENF, "entusiasma", "Sí"), reaccion("sal-f2", ENF, "entusiasma", "Sí"), eje("horario", "predecible")],
  });
  assert.deepEqual(siguientePendiente(e), { tipo: "otro_foco", carrera_id: ARQ });
  e = { ...e, notas: [...e.notas, eje("ingresos", "estables")] };
  assert.deepEqual(siguientePendiente(e), { tipo: "finalistas" });
  assert.equal(puedeAvanzar(3, e).ok, false);
  assert.deepEqual(puedeAvanzar(3, e).faltan, [{ tipo: "finalistas" }]);
  // Una sola finalista no basta si hay al menos 2 candidatas.
  assert.deepEqual(siguientePendiente({ ...e, finalistas: [DER] }), { tipo: "finalistas" });
  const listo = { ...e, finalistas: [DER, ARQ] };
  assert.deepEqual(siguientePendiente(listo), { tipo: "listo3" });
  assert.deepEqual(puedeAvanzar(3, listo), { ok: true, faltan: [] });
  // puedeAvanzar(2) no mira la fase 3.
  assert.deepEqual(puedeAvanzar(2, e), { ok: true, faltan: [] });
});

test("fase 3: candidatas, finalistas vigentes y mínimo", () => {
  const e = fase3({ finalistas: [ARQ, "c-otra", DER, ARQ] });
  assert.deepEqual(candidatasFinalistas(e), [DER, MED, ENF, ARQ]);
  // Lo que ya no es candidata (o se repite) no cuenta.
  assert.deepEqual(finalistasVigentes(e), [ARQ, DER]);
  // Sin sugeridas ni focos: nada que elegir, el pendiente queda hecho.
  const vacio = estado({ fase: 3, no_sabe_carreras: true, carrerasTop1EnLugares: [] });
  assert.deepEqual(pendientesFase3(vacio), [{ tipo: "finalistas", ok: true }]);
  // Con una sola candidata basta con elegirla.
  const una = estado({ fase: 3, no_sabe_carreras: true, finalistas: [MED] });
  assert.deepEqual(pendientesFase3(una), [{ tipo: "finalistas", ok: true }]);
});

// ---------------------------------------------------------------------
// Fase 4 · Pon en la balanza
// ---------------------------------------------------------------------
const fase4 = (cambios = {}) => fase3({ fase: 4, finalistas: [DER, ARQ], ...cambios });
const eleccion = (c) => nota("eleccion", { carrera_id: c });

test("fase 4: prioridades → primera opción → plan B → por qué → listo4", () => {
  let e = fase4();
  assert.deepEqual(siguientePendiente(e), { tipo: "prioridades" });
  e = fase4({ prioridades: ["gusto"] });
  assert.deepEqual(siguientePendiente(e), { tipo: "eleccion" });
  e = fase4({ prioridades: ["gusto"], eleccion: DER });
  assert.deepEqual(siguientePendiente(e), { tipo: "plan_b" });
  e = fase4({ prioridades: ["gusto"], eleccion: DER, plan_b: ARQ });
  assert.deepEqual(siguientePendiente(e), { tipo: "porque_eleccion", carrera_id: DER });
  assert.equal(puedeAvanzar(4, e).ok, false);
  e = { ...e, notas: [...e.notas, eleccion(DER)] };
  assert.deepEqual(siguientePendiente(e), { tipo: "listo4" });
  // La fase 4 está completa, pero las sugeridas de la fase 3 no: puedeAvanzar(4) también las exige.
  const faltan = puedeAvanzar(4, e).faltan.map((f) => f.tipo);
  assert.ok(faltan.includes("reaccion") && !faltan.includes("eleccion") && !faltan.includes("plan_b"));
});

test("fase 4: una elección que ya no es finalista no cuenta; el plan B no puede ser la misma", () => {
  const e = fase4({ prioridades: ["costo"], eleccion: MED, plan_b: DER });
  assert.deepEqual(siguientePendiente(e), { tipo: "eleccion" });
  const igual = fase4({ prioridades: ["costo"], eleccion: DER, plan_b: DER });
  assert.deepEqual(siguientePendiente(igual), { tipo: "plan_b" });
  // Con una sola finalista no hay plan B; sin finalistas, solo las prioridades.
  const una = fase4({ finalistas: [DER], prioridades: ["costo"], eleccion: DER, notas: [...NOTAS_FASE2, eleccion(DER)] });
  assert.deepEqual(pendientesFase4(una).map((p) => p.tipo), ["prioridades", "eleccion", "porque_eleccion"]);
  assert.deepEqual(pendientesFase4(fase4({ finalistas: [] })).map((p) => p.tipo), ["prioridades"]);
});

// ---------------------------------------------------------------------
// Fase 5 · Tu plan
// ---------------------------------------------------------------------
const fase5 = (cambios = {}) => fase4({ fase: 5, prioridades: ["gusto"], eleccion: DER, plan_b: ARQ, ofertasEleccion: ["o-der-1", "o-der-2"], ...cambios });

test("fase 5: universidad de la primera opción → primer paso → listo5", () => {
  assert.deepEqual(siguientePendiente(fase5()), { tipo: "universidad", carrera_id: DER });
  // Una oferta que no es de su primera opción no cuenta.
  assert.deepEqual(siguientePendiente(fase5({ universidad: "o-otra" })), { tipo: "universidad", carrera_id: DER });
  assert.deepEqual(siguientePendiente(fase5({ universidad: "o-der-2" })), { tipo: "primer_paso" });
  assert.deepEqual(siguientePendiente(fase5({ universidad: "o-der-2", primer_paso: "Revisar la web" })), { tipo: "listo5" });
  // Si su primera opción no se ofrece en sus lugares, solo se pide el primer paso.
  assert.deepEqual(pendientesFase5(fase5({ ofertasEleccion: [] })).map((p) => p.tipo), ["primer_paso"]);
  // puedeAvanzar(5) exige también lo de la fase 4 (aquí falta el porqué de la primera opción).
  const faltan = puedeAvanzar(5, fase5({ universidad: "o-der-2", primer_paso: "x" })).faltan.map((f) => f.tipo);
  assert.ok(faltan.includes("porque_eleccion") && !faltan.includes("universidad") && !faltan.includes("primer_paso"));
});
