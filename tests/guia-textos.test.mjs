// Tests de src/lib/guia-textos.ts, guia-acciones.ts y guia-estado.ts (HU10) con el runner de Node: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { horasHabladas, lista, preguntaDe, preguntaLejania, saludoInicial, sugerenciasDe, PREFIERO_NO_DECIRLO } from "../src/lib/guia-textos.ts";
import { validarAccion } from "../src/lib/guia-acciones.ts";
import { buscarCarreras, carrerasDeFamilia, normalizar, ofertaEnLugares } from "../src/lib/guia-estado.ts";
import { FRECUENCIA } from "../src/lib/guia-lugares.ts";

const tray = (destino, horas, extra = {}) => ({
  origen_provincia: "1306", destino_departamento: destino, km: horas == null ? null : horas * 50, horas, sin_ruta: false, ...extra,
});
const CTX = {
  provincia: "Otuzco",
  departamentos: { "13": { nombre: "La Libertad", capital: "Trujillo" }, "15": { nombre: "Lima", capital: "Lima" }, "16": { nombre: "Loreto", capital: "Iquitos" } },
  trayectos: { "13": tray("13", 2.2), "15": tray("15", 11), "16": tray("16", null, { km: null, sin_ruta: true }), "14": tray("14", 0.4) },
  carreras: { med: "Medicina Humana" },
  tarjetas: { t1: "Un año lejos de casa" },
  reacciones: { t1: "desanimaria" },
  datosFoco: { carrera_id: "med", duracion: { texto: "7 años", fuente: "Web de la universidad" }, servicio: null, ingreso: { texto: "S/ 930 – 6 100 al mes", fuente: "Ponte en Carrera" } },
};
const UUID = "c1f3fed3-a7f8-475c-bc7b-01b8858c8e39";

test("lejanía: la frase usa las horas y la frecuencia calculadas", () => {
  assert.equal(
    preguntaLejania("15", CTX),
    `Desde Otuzco hasta Lima son unas 11 h por carretera (estimado). Con esa distancia, ${FRECUENCIA.mensual.charAt(0).toLowerCase()}${FRECUENCIA.mensual.slice(1)} ¿Cómo te sentirías con eso?`,
  );
  assert.match(preguntaLejania("13", CTX), /hasta Trujillo son unas 2,5 h por carretera.*casi todos los fines de semana/);
  assert.match(preguntaLejania("16", CTX), /no hay carretera directa a Iquitos/);
  assert.equal(horasHabladas(tray("15", 15)), "más de 14 h");
  assert.equal(horasHabladas(tray("14", 0.4)), "unos 25 min");
});

test("sugerencias: máx. 3, con «Prefiero no decirlo» donde aplica", () => {
  const lej = sugerenciasDe({ tipo: "lejania", departamento: "15" }, CTX);
  assert.deepEqual(lej.map((s) => s.efecto.valor), ["me_animo", "lo_pensaria", "no_me_iria"]);
  for (const o of [{ tipo: "motivo", carrera_id: "med" }, { tipo: "presion", presion: "familia" }, { tipo: "porque", carrera_id: "med", tarjeta_id: "t1" }]) {
    const s = sugerenciasDe(o, CTX);
    assert.ok(s.length <= 3);
    assert.deepEqual(s.at(-1).efecto, { tipo: "nota", resumen: PREFIERO_NO_DECIRLO.resumen, valor: null });
  }
  const eje = sugerenciasDe({ tipo: "eje", carrera_id: "med", eje: "estudios" }, CTX);
  assert.deepEqual(eje.map((s) => s.efecto.valor), ["cortos", "largos_ok", "sin_preferencia"]);
  assert.equal(sugerenciasDe({ tipo: "lugares" }, CTX)[0].efecto.accion, "lugares_no_sabe");
  assert.equal(sugerenciasDe({ tipo: "otro_foco", carrera_id: "med" }, CTX)[0].efecto.accion, "cambiar_foco");
  // Todos los resúmenes caben en la nota.
  for (const o of [{ tipo: "lejania", departamento: "15" }, { tipo: "eje", carrera_id: "med", eje: "personas" }]) {
    for (const s of sugerenciasDe(o, CTX)) assert.ok(s.efecto.resumen.length <= 160);
  }
});

test("preguntas: eje apoyado en un dato del foco y porqué según la reacción", () => {
  assert.match(preguntaDe({ tipo: "eje", carrera_id: "med", eje: "estudios" }, CTX), /Medicina Humana dura 7 años/);
  assert.match(preguntaDe({ tipo: "eje", carrera_id: "med", eje: "ingresos" }, CTX), /Según Ponte en Carrera.*S\/ 930 – 6 100 al mes/);
  assert.equal(preguntaDe({ tipo: "porque", carrera_id: "med", tarjeta_id: "t1" }, CTX), "¿Por qué te desanimaría?");
  const respuesta = sugerenciasDe({ tipo: "reaccion", carrera_id: "med", tarjeta_id: "t1" }, { ...CTX, datosFoco: null })[0].efecto.respuesta;
  assert.equal(respuesta, "No tengo un dato verificado sobre eso.");
});

test("saludo y listas en español", () => {
  assert.equal(lista(["Salud", "Ciencias Naturales", "Ingeniería y tecnología"]), "Salud, Ciencias Naturales e Ingeniería y tecnología");
  assert.equal(lista(["a", "b"]), "a y b");
  assert.match(saludoInicial(["I", "A", "S"], ["Salud", "Educación", "Arte"])[0], /investigar, crear y ayudar a otros/);
});

test("validarAccion: forma del cuerpo", () => {
  const base = { evaluacion_id: UUID };
  assert.ok("error" in validarAccion({ tipo: "residencia", provincia: "1306" }));
  assert.deepEqual(validarAccion({ ...base, tipo: "residencia", provincia: "1306" }).accion, { tipo: "residencia", provincia: "1306" });
  assert.ok("error" in validarAccion({ ...base, tipo: "agregar_lugar", departamento: "Lima" }));
  assert.deepEqual(validarAccion({ ...base, tipo: "lugares_no_sabe" }).accion, { tipo: "lugares_no_sabe", valor: true });
  assert.match(validarAccion({ ...base, tipo: "presiones", lista: ["nada", "familia"] }).error, /Nada en especial/);
  assert.match(validarAccion({ ...base, tipo: "presiones", lista: ["otra"] }).error, /presiones/);
  assert.match(validarAccion({ ...base, tipo: "editar_nota", nota_id: UUID, resumen: "x".repeat(161) }).error, /160/);
  assert.match(validarAccion({ ...base, tipo: "editar_nota", nota_id: UUID, resumen: "   " }).error, /vacío/);
  assert.match(validarAccion({ ...base, tipo: "editar_nota", nota_id: UUID }).error, /texto o el valor/);
  assert.match(validarAccion({ ...base, tipo: "ir_fase", fase: 6 }).error, /fases 1 a 5/);
  assert.deepEqual(validarAccion({ ...base, tipo: "universidad", rol: "primera", oferta_id: base.evaluacion_id }).accion, { tipo: "universidad", rol: "primera", oferta_id: base.evaluacion_id });
  assert.match(validarAccion({ ...base, tipo: "universidad", rol: "otra", oferta_id: base.evaluacion_id }).error, /plan B/);
  assert.deepEqual(validarAccion({ ...base, tipo: "primer_paso", texto: " Ir a  la web " }).accion, { tipo: "primer_paso", texto: "Ir a la web" });
  assert.deepEqual(validarAccion({ ...base, tipo: "ir_fase", fase: 4 }).accion, { tipo: "ir_fase", fase: 4 });
  assert.deepEqual(validarAccion({ ...base, tipo: "prioridades", lista: ["costo", "gusto", "costo"] }).accion, { tipo: "prioridades", lista: ["costo", "gusto"] });
  assert.match(validarAccion({ ...base, tipo: "prioridades", lista: ["costo", "gusto", "afinidad", "duracion"] }).error, /hasta 3/);
  assert.match(validarAccion({ ...base, tipo: "prioridades", lista: ["fama"] }).error, /prioridades/);
  assert.deepEqual(validarAccion({ ...base, tipo: "elegir", carrera_id: base.evaluacion_id, rol: "plan_b" }).accion, { tipo: "elegir", carrera_id: base.evaluacion_id, rol: "plan_b" });
  assert.match(validarAccion({ ...base, tipo: "elegir", carrera_id: base.evaluacion_id, rol: "tercera" }).error, /plan B/);
  assert.deepEqual(validarAccion({ ...base, tipo: "porque_eleccion", resumen: "  Me   gusta  " }).accion, { tipo: "porque_eleccion", resumen: "Me gusta" });
  assert.match(validarAccion({ ...base, tipo: "porque_eleccion", resumen: " " }).error, /por qué/);
  assert.deepEqual(validarAccion({ ...base, tipo: "ir_fase", fase: 3 }).accion, { tipo: "ir_fase", fase: 3 });
  assert.deepEqual(validarAccion({ ...base, tipo: "finalista", carrera_id: base.evaluacion_id, valor: true }).accion, { tipo: "finalista", carrera_id: base.evaluacion_id, valor: true });
  assert.match(validarAccion({ ...base, tipo: "finalista", carrera_id: base.evaluacion_id }).error, /balanza/);
  assert.match(validarAccion({ ...base, tipo: "volar" }).error, /Acción desconocida/);
});

test("oferta en los lugares, carreras por familia y buscador sin tildes", () => {
  const cat = [
    { id: "med", nombre: "Medicina Humana", familia_id: "sal", oferta: { "13": 3, "15": 12 } },
    { id: "enf", nombre: "Enfermería", familia_id: "sal", oferta: { "13": 4 } },
    { id: "obs", nombre: "Obstetricia", familia_id: "sal", oferta: { "04": 2 } },
    { id: "med-vet", nombre: "Medicina Veterinaria", familia_id: "nat", oferta: { "06": 1 } },
  ];
  const nombres = { "13": "La Libertad", "15": "Lima" };
  assert.deepEqual(ofertaEnLugares(cat[0], ["15", "13"], nombres), [
    { departamento: "15", nombre: "Lima", universidades: 12 },
    { departamento: "13", nombre: "La Libertad", universidades: 3 },
  ]);
  const { en, otras } = carrerasDeFamilia(cat, "sal", ["13"]);
  assert.deepEqual(en.map((c) => c.id), ["enf", "med"]); // más universidades primero
  assert.equal(otras, 1);
  assert.equal(normalizar("  ENFERMERÍA  humana "), "enfermeria humana");
  assert.deepEqual(buscarCarreras(cat, "medicina", ["13"]).map((c) => c.id), ["med", "med-vet"]);
  assert.deepEqual(buscarCarreras(cat, "enfermeria", []).map((c) => c.id), ["enf"]);
});

test("pregunta del eje: las siglas del dato no pasan a minúscula", () => {
  const ctx = { ...CTX, datosFoco: { ...CTX.datosFoco, servicio: { texto: "SERUMS: 12 meses de servicio al titularte", fuente: "MINSA" } } };
  const p = preguntaDe({ tipo: "eje", carrera_id: "med", eje: "estudios" }, ctx);
  assert.match(p, /al egresar: SERUMS: 12 meses/);
  assert.match(preguntaDe({ tipo: "eje", carrera_id: "med", eje: "lugar" }, { ...ctx, datosFoco: { ...ctx.datosFoco, servicio: { texto: "Colegiatura para ejercer", fuente: "Equipo" } } }), /al egresar: colegiatura/);
});
