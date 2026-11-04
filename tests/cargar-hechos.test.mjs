// Tests del validador de scripts/lib/hechos-tarjetas.mjs (HU10, sección 13) sin base de datos: npm test
// Usa los CSV de tests/fixtures (filas buenas y malas) con un catálogo mínimo en memoria.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLUMNAS_HECHOS, COLUMNAS_TARJETAS, crearContexto, importar, leerCsv, parsearCsv } from "../scripts/lib/hechos-tarjetas.mjs";

const ID = { der: "bda2a096-5555-4b46-bdab-7b3b2e199660", enf: "c400d6ba-6ce5-4f69-82b8-330c72ae6929", med: "c1f3fed3-a7f8-475c-bc7b-01b8858c8e39", nut: "1139262e-34a6-4f41-a79f-8608acc18d30" };
const oferta = (id, carrera_id, institucion_codigo, departamento, codigo_local) => ({ id, carrera_id, institucion_codigo, departamento, codigo_local, nombre_filial: null, horario: "regular", activo: true });
const enum3 = (a, b) => [a, b, "mixto"];

function contexto(hechos = []) {
  return crearContexto({
    hoy: "2026-11-04",
    atributos: [
      { clave: "perfil_estudios", aplica_a: "familia", tipo_valor: "enum", opciones: enum3("cortos", "largos_ok"), vigencia_dias: null, fuentes_permitidas: ["equipo_rumbo"] },
      { clave: "perfil_horario", aplica_a: "familia", tipo_valor: "enum", opciones: enum3("predecible", "variable_ok"), vigencia_dias: null, fuentes_permitidas: ["equipo_rumbo"] },
      { clave: "perfil_lugar", aplica_a: "familia", tipo_valor: "enum", opciones: enum3("cerca_familia", "dispuesto_mudarse"), vigencia_dias: null, fuentes_permitidas: ["equipo_rumbo"] },
      { clave: "perfil_ingresos", aplica_a: "familia", tipo_valor: "enum", opciones: enum3("estables", "altos_con_riesgo"), vigencia_dias: null, fuentes_permitidas: ["equipo_rumbo"] },
      { clave: "ingreso_egresados", aplica_a: "carrera", tipo_valor: "rango", opciones: null, vigencia_dias: 365, fuentes_permitidas: ["ponte_en_carrera"] },
      { clave: "servicio_post_egreso", aplica_a: "carrera", tipo_valor: "texto", opciones: null, vigencia_dias: 730, fuentes_permitidas: ["minsa"] },
      { clave: "duracion_anios", aplica_a: "oferta", tipo_valor: "numero", opciones: null, vigencia_dias: 730, fuentes_permitidas: ["web_universidad"] },
    ],
    fuentes: ["equipo_rumbo", "ponte_en_carrera", "minsa", "web_universidad"].map((clave, i) => ({ clave, id: `f${i}`, activa: true })),
    familias: [{ id: "sal", nombre: "Ciencias de la salud" }, { id: "der", nombre: "Derecho y ciencias políticas" }, { id: "edu", nombre: "Educación" }, { id: "neg", nombre: "Negocios y economía" }],
    carreras: [
      { id: ID.der, nombre: "Derecho", nombre_sunedu: "DERECHO", familia_id: "der", activo: true },
      { id: ID.enf, nombre: "Enfermería", nombre_sunedu: "ENFERMERÍA", familia_id: "sal", activo: true },
      { id: ID.med, nombre: "Medicina Humana", nombre_sunedu: "MEDICINA HUMANA", familia_id: "sal", activo: true },
      { id: ID.nut, nombre: "Nutrición", nombre_sunedu: "NUTRICIÓN", familia_id: "sal", activo: true },
    ],
    instituciones: [
      { codigo: "004", nombre: "Universidad Nacional de Trujillo", siglas: "UNT", activo: true, licenciada: true },
      { codigo: "030", nombre: "Universidad Privada Antenor Orrego", siglas: "UPAO", activo: true, licenciada: true },
    ],
    ofertas: [
      oferta("69beeb16-14fd-4036-8eba-4348e8a03093", ID.med, "030", "LA LIBERTAD", "SL01"),
      oferta("095306e1-21e0-4dc7-baf7-9bf5f86a642e", ID.med, "030", "PIURA", "F01L01"),
      oferta("7ddd8fb3-34f4-4304-be94-8c588a3a12bf", ID.der, "030", "LA LIBERTAD", "SL01"),
      oferta("ed82c0c4-f3a5-49cc-bcf9-b96d1ee069dc", ID.der, "030", "PIURA", "F01L01"),
      oferta("1e8f73d9-8733-4e8d-9259-07d355cef651", ID.der, "004", "LA LIBERTAD", "SL01"),
      oferta("572f9424-2daf-43d1-a935-b5dd318fd72d", ID.enf, "004", "LA LIBERTAD", "SL01"),
      oferta("bfed6499-f1e8-4487-9343-03ef890cbf42", ID.enf, "004", "LA LIBERTAD", "F01L01"),
      oferta("e6678b77-f825-4198-ab25-4d675127a23f", ID.enf, "004", "LA LIBERTAD", "F02L01"),
    ],
    programas: [],
    hechos,
  });
}

async function correr(ctx = contexto()) {
  const hechos = leerCsv("tests/fixtures/hechos-mixto.csv", COLUMNAS_HECHOS).filas;
  const tarjetas = leerCsv("tests/fixtures/tarjetas-mixto.csv", COLUMNAS_TARJETAS).filas;
  const r = await importar({ db: null, ctx, hechos, tarjetas, dryRun: true });
  const por = (archivo) => Object.fromEntries(r.filter((x) => x.archivo === archivo && x.ref).map((x) => [`${x.fila}:${x.ref}`, x]));
  return { r, hechos: por("hechos"), tarjetas: por("tarjetas") };
}
const columnas = (x) => x.errores.map((e) => e.columna);

test("CSV: comillas, comas y saltos de línea dentro de una celda; cada fila guarda su línea de inicio", () => {
  const { cabecera, filas } = parsearCsv('a,b\r\n1,"x, ""y""\nz"\n2,w\n');
  assert.deepEqual(cabecera, ["a", "b"]);
  assert.deepEqual(filas.map((f) => [f.linea, f.datos.b]), [[2, 'x, "y"\nz'], [4, "w"]]);
});

test("hechos: acepta las filas buenas y rechaza cada error en su columna", async () => {
  const { hechos: h } = await correr();
  const ok = Object.values(h).filter((x) => x.resultado !== "rechazado").map((x) => x.ref);
  assert.deepEqual(ok, ["PRUEBA-CSV-H01", "PRUEBA-CSV-H02", "PRUEBA-CSV-H03", "PRUEBA-CSV-H05", "PRUEBA-CSV-H18"]);
  assert.deepEqual(columnas(h["5:PRUEBA-CSV-H04"]), ["atributo_clave"]);   // atributo inexistente
  assert.deepEqual(columnas(h["7:PRUEBA-CSV-H06"]), ["entidad_tipo"]);     // no coincide con aplica_a
  assert.deepEqual(columnas(h["8:PRUEBA-CSV-H07"]), ["entidad_ref"]);      // carrera que no existe
  assert.match(h["9:PRUEBA-CSV-H08"].errores[0].motivo, /coincide con 3 ofertas/); // oferta ambigua
  assert.deepEqual(columnas(h["10:PRUEBA-CSV-H09"]), ["valor"]);           // JSON inválido
  assert.match(h["11:PRUEBA-CSV-H10"].errores[0].motivo, /mayor que max/);
  assert.match(h["12:PRUEBA-CSV-H11"].errores[0].motivo, /no es una opción válida/);
  assert.deepEqual(columnas(h["13:PRUEBA-CSV-H12"]), ["fuente_clave"]);    // fuente inexistente
  assert.match(h["14:PRUEBA-CSV-H13"].errores[0].motivo, /solo admite: minsa/);
  assert.deepEqual(columnas(h["15:PRUEBA-CSV-H14"]), ["entidad_ref", "url", "fecha_fuente", "vence_el"]);
  assert.match(h["16:PRUEBA-CSV-H01"].errores[0].motivo, /repetido: ya está en la fila 2/);
  assert.match(h["17:PRUEBA-CSV-H15"].errores[0].motivo, /entre comillas/);
  assert.match(h["18:PRUEBA-CSV-H16"].errores[0].motivo, /la fila 4 ya trae perfil_estudios/);
  assert.ok(columnas(h["20:PRUEBA CSV H17"]).includes("fecha_fuente"));    // fecha futura
});

test("hechos: sin vence_el, vence a los vigencia_dias desde hoy; con vence_el, se respeta", async () => {
  const ctx = contexto();
  await correr(ctx);
  assert.equal(ctx.aprobados.get(`ingreso_egresados|c:${ID.der}`), "PRUEBA-CSV-H01");
  const { validarHecho } = await import("../scripts/lib/hechos-tarjetas.mjs");
  const base = { ref_externa: "H1", atributo_clave: "ingreso_egresados", entidad_tipo: "carrera", entidad_ref: "Derecho", valor: '{"min":1,"max":2}', texto_corto: "S/ 1 – 2", fuente_clave: "ponte_en_carrera" };
  assert.equal(validarHecho(contexto(), base).registro.vence_el, "2027-11-04");
  assert.equal(validarHecho(contexto(), { ...base, vence_el: "2027-01-31" }).registro.vence_el, "2027-01-31");
});

test("hechos: otro ref_externa para un atributo y entidad ya aprobados se rechaza; el mismo ref actualiza", async () => {
  const previo = { id: "11111111-1111-1111-1111-111111111111", atributo_clave: "ingreso_egresados", estado: "aprobado", carrera_id: ID.der };
  let { hechos: h } = await correr(contexto([{ ...previo, ref_externa: "H-VIEJO" }]));
  assert.match(h["2:PRUEBA-CSV-H01"].errores[0].motivo, /ya hay un hecho aprobado \(H-VIEJO\)/);
  ({ hechos: h } = await correr(contexto([{ ...previo, ref_externa: "PRUEBA-CSV-H01" }])));
  assert.equal(h["2:PRUEBA-CSV-H01"].resultado, "actualizado");
});

test("tarjetas: hechos_refs, familia de la carrera, tipo, eje, frases y cifras sin respaldo", async () => {
  const { tarjetas: t } = await correr();
  const ok = Object.values(t).filter((x) => x.resultado !== "rechazado").map((x) => `${x.fila}:${x.ref}`);
  assert.deepEqual(ok, ["2:PRUEBA-CSV-T01", "4:PRUEBA-CSV-T02", "12:PRUEBA-CSV-T10"]); // T01 ocupa 2 líneas
  assert.match(t["5:PRUEBA-CSV-T03"].errores[0].motivo, /no existe el hecho PRUEBA-CSV-H99/);
  assert.match(t["6:PRUEBA-CSV-T04"].errores[0].motivo, /fue rechazado en esta carga/);
  assert.match(t["7:PRUEBA-CSV-T05"].errores[0].motivo, /es de la familia der, no de sal/);
  assert.deepEqual(columnas(t["8:PRUEBA-CSV-T06"]), ["tipo", "eje"]);
  assert.deepEqual(columnas(t["9:PRUEBA-CSV-T07"]), ["texto", "orden"]);
  assert.match(t["10:PRUEBA-CSV-T08"].errores[0].motivo, /tiene una cifra/);
  assert.deepEqual(columnas(t["11:PRUEBA-CSV-T09"]), ["familia"]);
});

test("tarjetas: una tarjeta real no puede apuntar a un hecho PRUEBA-", async () => {
  const { validarTarjeta } = await import("../scripts/lib/hechos-tarjetas.mjs");
  const d = { ref_externa: "T1", familia: "sal", carrera: "", tipo: "duro", titulo: "x", texto: "x.", eje: "", hechos_refs: "PRUEBA-H1", orden: "" };
  const v = validarTarjeta(contexto(), d, () => ({ id: "x" }));
  assert.match(v.errores[0].motivo, /hecho de prueba/);
});
