// Recorrido completo de la guía (fases 1 a 5) y la encuesta SUS (HU10–HU12) contra el servidor local y los
// datos de prueba PRUEBA- (scripts/sembrar-guia-prueba.mjs). Registra un participante por
// la API, responde el test, recorre la guía con todas las acciones y, al final, borra el
// participante (su evaluación, sesión, mensajes y notas caen en cascada) y las tarjetas
// extra que crea aquí. Consume un número de seq_codigo_pre.
//
// Uso (en la raíz del proyecto, con `npm run dev` corriendo):
//   node --env-file=.env.local scripts/sembrar-guia-prueba.mjs
//   node --env-file=.env.local scripts/probar-guia.mjs [http://localhost:3000] [--ver-chat]
//   node --env-file=.env.local scripts/borrar-guia-prueba.mjs
//
// Requiere las migraciones 0005 a 0007. Con GEMINI_API_KEY en el servidor, el paso del chat escrito y las
// sugerencias de la fase 3 usan la IA (gasta unas pocas llamadas); sin ella, los textos de respaldo.

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const BASE = process.argv.slice(2).find((x) => !x.startsWith("--")) ?? "http://localhost:3000";
const VER_CHAT = process.argv.includes("--ver-chat");
const PREFIJO_EXTRA = "PRUEBA-T-DER-EXTRA-";
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

let pasos = 0;
const paso = (t) => console.log(`  ${String(++pasos).padStart(2)}. ${t}`);

async function pedir(metodo, ruta, cuerpo, esperado = 200) {
  const r = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  assert.equal(r.status, esperado, `${metodo} ${ruta} ${cuerpo?.tipo ?? ""} → ${r.status} (esperaba ${esperado}): ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}

let participanteId = null;
let ev = null;
const accion = (tipo, extra = {}, esperado = 200) => pedir("POST", "/api/guia/accion", { evaluacion_id: ev, tipo, ...extra }, esperado);
const estado = () => pedir("GET", `/api/guia/estado?evaluacion=${ev}`);
const sug = (e, id) => {
  assert.ok(e.siguiente.sugerencias.some((s) => s.id === id), `no hay sugerencia ${id} en ${JSON.stringify(e.siguiente.sugerencias)}`);
  return accion("sugerencia", { id, para: e.siguiente.clave });
};
const notasDb = async (filtro) => {
  const { data, error } = await filtro(db.from("nota_alumno").select("*").eq("evaluacion_id", ev));
  if (error) throw new Error(error.message);
  return data;
};
const buscar = async (q) => (await pedir("GET", `/api/guia/carreras?evaluacion=${ev}&q=${encodeURIComponent(q)}`)).carreras;

try {
  // ---------- Preparación ----------
  const { count } = await db.from("tarjeta_realidad").select("*", { count: "exact", head: true }).like("ref_externa", "PRUEBA-%");
  if (!count) throw new Error("No hay tarjetas PRUEBA-. Corre antes scripts/sembrar-guia-prueba.mjs.");

  const reg = await pedir("POST", "/api/participantes", {
    consentimiento: true, grupo: "pre", edad: 17, grado_ciclo: "5.º de secundaria", tipo_institucion: "Pública", orientacion_previa: false,
  }, 201);
  participanteId = reg.participanteId;
  ev = reg.evaluacionId;
  console.log(`Participante de prueba ${reg.codigo} (evaluación ${ev})`);

  // Antes del test, la guía no abre.
  const sinTest = await pedir("GET", `/api/guia/estado?evaluacion=${ev}`, undefined, 409);
  assert.equal(sinTest.paso, "test");
  paso("sin test: 409 con paso = test");

  // Test con S e I altos → la familia n.º 1 es Salud.
  const { data: items } = await db.from("item_test").select("numero, dimension");
  const valor = { S: 5, I: 4, R: 2, A: 2, E: 1, C: 2 };
  for (const it of items) await pedir("PUT", "/api/test/respuestas", { evaluacion_id: ev, item_numero: it.numero, valor: valor[it.dimension] });
  await pedir("POST", "/api/test/completar", { evaluacion_id: ev });

  // Tarjetas extra de Derecho (orden 3 a 7) para el carrusel: se devuelven 6 y solo 2 son obligatorias.
  const { data: derecho } = await db.from("carrera").select("id, nombre").eq("nombre", "Derecho").single();
  const extras = [3, 4, 5, 6, 7].map((o) => ({
    ref_externa: `${PREFIJO_EXTRA}${o}`, familia_id: "der", carrera_id: derecho.id, tipo: o % 2 ? "duro" : "engancha",
    titulo: `Tarjeta opcional ${o}`, texto: "Tarjeta de prueba del carrusel.", orden: o, activa: true,
  }));
  const ins = await db.from("tarjeta_realidad").insert(extras);
  if (ins.error) throw new Error(ins.error.message);

  // ---------- Fase 1 ----------
  console.log("Fase 1 · Punto de partida");
  let e = await estado();
  assert.equal(e.fase, 1);
  assert.equal(e.siguiente.objetivo.tipo, "residencia");
  assert.equal(e.mensajes.filter((m) => m.rol === "ia").length, 3, "saludo (2) + primera pregunta");
  assert.equal(e.lienzo.fase1.familias.length, 8);
  assert.equal(e.lienzo.fase1.familias[0].id, "sal");
  assert.equal((await estado()).mensajes.length, 3, "un segundo GET no vuelve a saludar");
  paso("GET estado crea la sesión, saluda una sola vez y pide la residencia");

  const geo = await pedir("GET", "/api/guia/geo");
  assert.equal(geo.departamentos.length, 25);
  assert.ok(geo.departamentos.find((d) => d.codigo === "13").provincias.some((p) => p.codigo === "1306" && p.nombre === "Otuzco"));
  paso("GET geo: 25 departamentos con sus provincias");

  await accion("agregar_lugar", { departamento: "15" }, 400);
  await accion("residencia", { provincia: "9999" }, 404);
  e = await accion("residencia", { provincia: "1306" });
  assert.equal(e.residencia.provincia.nombre, "Otuzco");
  assert.equal(e.siguiente.objetivo.tipo, "lugares");
  assert.ok(e.mensajes.some((m) => m.rol === "sistema" && m.texto === "Vives en Otuzco, La Libertad"));
  assert.equal(e.mensajes.at(-1).rol, "ia", "pregunta el siguiente pendiente");
  const errAvance = await accion("ir_fase", { fase: 2 }, 400);
  assert.deepEqual(errAvance.faltan.map((f) => f.etiqueta), ["Dónde estudiarías", "Tus carreras"]);
  paso("residencia: Otuzco; sin residencia no se añaden lugares (400); ir_fase con pendientes 400 + faltan");

  e = await accion("lugares_no_sabe", { valor: true });
  assert.equal(e.lugares_no_sabe, true);
  assert.deepEqual(e.lugares_busqueda.map((l) => l.codigo), ["13"], "sin lugares se busca en la residencia");
  e = await accion("agregar_lugar", { departamento: "15" });
  assert.equal(e.lugares_no_sabe, false, "agregar_lugar apaga «Todavía no sé»");
  await accion("lugares_no_sabe", { valor: true }, 400);
  e = await accion("agregar_lugar", { departamento: "13" });
  e = await accion("agregar_lugar", { departamento: "16" });
  await accion("agregar_lugar", { departamento: "14" }, 400);
  await accion("agregar_lugar", { departamento: "13" }, 400);
  const lima = e.lugares.find((l) => l.codigo === "15");
  assert.equal(lima.trayecto.horas_texto, "más de 14 h por carretera");
  assert.equal(lima.trayecto.frecuencia, "Lo realista sería verlos en feriados largos y al terminar cada ciclo.");
  assert.ok(lima.trayecto.km > 0);
  assert.equal(e.lugares.find((l) => l.codigo === "16").trayecto.sin_ruta, true);
  assert.deepEqual(e.pendientes.filter((p) => p.objetivo.tipo === "lejania").map((p) => p.objetivo.departamento), ["15", "13", "16"]);
  paso("lugares: «Todavía no sé» ↔ lista (checks), máximo 3, trayecto con horas, km y frecuencia");

  assert.equal(e.siguiente.objetivo.tipo, "lejania");
  assert.match(e.siguiente.pregunta, /^Desde Otuzco hasta Lima son más de 14 h por carretera \(estimado\)\. Con esa distancia, lo realista sería verlos/);
  e = await sug(e, "lo_pensaria");
  let n = e.lugares.find((l) => l.codigo === "15").nota;
  assert.equal(n.valor, "lo_pensaria");
  assert.equal(n.resumen, "Lo pensarías: extrañarías a tu familia");
  assert.equal(n.origen, "ia");
  await accion("sugerencia", { id: "lo_pensaria", para: e.siguiente.clave }, 200); // La Libertad también tiene lo_pensaria
  e = await estado();
  assert.equal(e.siguiente.objetivo.departamento, "16");
  await accion("sugerencia", { id: "no_decir", para: e.siguiente.clave }, 409);
  e = await sug(e, "no_me_iria");
  assert.ok(e.mensajes.some((m) => m.rol === "ia" && /quita Loreto de tus lugares/.test(m.texto)), "ofrece quitar, sin quitar");
  assert.ok(e.lugares.some((l) => l.codigo === "16"));
  e = await accion("quitar_lugar", { departamento: "16" });
  assert.equal((await notasDb((q) => q.eq("tipo", "lugar").eq("departamento", "16").eq("activa", true))).length, 0);
  await accion("quitar_lugar", { departamento: "16" }, 400);
  paso("lejanía con sugerencias (resumen y valor fijos, origen ia); sugerencia vencida 409; quitar lugar desactiva su nota");

  assert.equal(e.siguiente.objetivo.tipo, "elegir");
  await pedir("GET", `/api/guia/carreras?evaluacion=${ev}&q=a`, undefined, 400);
  const med = (await buscar("MEDICINA humana"))[0];
  assert.equal(med.nombre, "Medicina Humana");
  assert.ok(med.oferta.some((o) => o.departamento === "15") && med.oferta.some((o) => o.departamento === "13"));
  const busq = await buscar("ingenieria");
  assert.ok(busq.length <= 8 && busq.length > 0);
  const civil = (await buscar("Ingeniería Civil")).find((c) => c.nombre === "Ingeniería Civil");
  paso("buscador nacional sin tildes, máx. 8, con la oferta en los lugares");

  e = await accion("no_sabe_carreras", { valor: true });
  assert.equal(e.no_sabe_carreras, true);
  e = await accion("agregar_carrera", { carrera_id: derecho.id });
  assert.equal(e.no_sabe_carreras, false, "agregar_carrera apaga «Todavía no sé»");
  await accion("no_sabe_carreras", { valor: true }, 400);
  await accion("agregar_carrera", { carrera_id: derecho.id }, 400);
  await accion("agregar_carrera", { carrera_id: "00000000-0000-4000-8000-000000000000" }, 404);
  e = await accion("agregar_carrera", { carrera_id: civil.id });
  assert.deepEqual(e.carreras_en_mente.map((c) => c.nombre), ["Derecho", "Ingeniería Civil"]);
  const sal = e.lienzo.fase1.familias.find((f) => f.id === "sal");
  const medEnSal = sal.carreras.find((c) => c.nombre === "Medicina Humana");
  assert.ok(medEnSal.oferta.find((o) => o.departamento === "15").universidades > 0);
  assert.equal(typeof sal.otras_carreras, "number");
  assert.equal(e.lienzo.fase1.familias.find((f) => f.id === "der").carreras.find((c) => c.id === derecho.id).en_mente, true);
  paso("carreras en mente: checks de «Todavía no sé»; familias con oferta por lugar");

  assert.equal(e.siguiente.objetivo.tipo, "motivo");
  e = await sug(e, "motivo_1");
  assert.equal(e.carreras_en_mente[0].motivo.resumen, "Te llama la atención lo que se hace en Derecho");
  e = await sug(e, "no_decir");
  assert.equal(e.carreras_en_mente[1].motivo.resumen, "Preferiste no decirlo");
  paso("motivos con sugerencias, incluido «Prefiero no decirlo»");

  await accion("presiones", { lista: ["nada", "familia"] }, 400);
  e = await accion("presiones", { lista: ["familia", "dinero"] });
  assert.equal(e.siguiente.objetivo.presion, "familia");
  e = await sug(e, "presion_1");
  e = await sug(e, "no_decir");
  const pres = e.notas.find((x) => x.tipo === "presion" && x.presion === "familia");
  await accion("editar_nota", { nota_id: pres.id, valor: "me_animo" }, 400);
  e = await accion("editar_nota", { nota_id: pres.id, resumen: "Tu papá quiere que estudies Derecho" });
  const pres2 = e.notas.find((x) => x.tipo === "presion" && x.presion === "familia");
  assert.equal(pres2.origen, "participante");
  assert.equal(pres2.resumen, "Tu papá quiere que estudies Derecho");
  await accion("editar_nota", { nota_id: pres.id, resumen: "otra" }, 409);
  const [vieja] = await notasDb((q) => q.eq("id", pres.id));
  assert.equal(vieja.activa, false);
  assert.ok(e.mensajes.some((m) => m.texto === "Corregiste lo que entendió Rumbo"));
  paso("presiones, notas de presión y editar_nota (versión nueva con origen participante)");

  assert.equal(e.siguiente.objetivo.tipo, "listo1");
  assert.equal(e.avance.fase1.ok, true);
  e = await sug(e, "tiempo_viaje");
  assert.match(e.mensajes.at(-2).texto, /estimado por carretera/);
  e = await sug(e, "realidad");
  assert.equal(e.fase, 2);
  assert.equal(e.fase_max, 2);
  paso("listo1: pregunta frecuente y «Pasemos a la realidad» → fase 2");

  // ---------- Fase 2 ----------
  console.log("Fase 2 · Conoce la realidad");
  assert.equal(e.focos.length, 3, "Derecho, Ingeniería Civil y una de Salud (familia n.º 1 del test)");
  assert.equal(e.focos[2].de_test, true);
  let l = e.lienzo.fase2;
  assert.equal(l.foco.id, derecho.id);
  // Con datos reales cargados, los valores cambian: se revisa la forma (texto y fuente) o null.
  assert.ok(l.datos.ingreso_egresados === null || (l.datos.ingreso_egresados.texto && l.datos.ingreso_egresados.fuente));
  assert.equal(l.datos.despues_de_egresar, null, "sin hecho → null");
  assert.ok(l.datos.duracion === null || /año/.test(l.datos.duracion.texto));
  assert.deepEqual(l.donde.map((d) => d.departamento), ["15", "13"]);
  assert.ok(l.donde[0].universidades > 0 && l.donde[0].trayecto.frecuencia);
  assert.equal(l.tarjetas.length, 6, "hasta 6 tarjetas");
  // Con tarjetas reales y de prueba juntas, el orden puede repetirse: se revisa que vengan ordenadas.
  assert.ok(l.tarjetas.every((t, i, xs) => i === 0 || xs[i - 1].orden <= t.orden), "tarjetas por orden");
  assert.deepEqual(l.tarjetas.map((t) => t.obligatoria), [true, true, false, false, false, false]);
  assert.ok(l.ficha.que_se_hace !== undefined);
  assert.equal(l.progreso.total, 5, "2 reacciones + 2 porqués + eje");
  paso("lienzo del foco: datos clave, dónde estudiarla, 6 tarjetas (2 obligatorias) y progreso");

  const [t1, t2, t3] = l.tarjetas;
  const der0 = e.ranking.find((f) => f.id === "der").ajuste;
  await accion("reaccion", { tarjeta_id: t1.id, valor: "odio" }, 400);
  await accion("reaccion", { tarjeta_id: "00000000-0000-4000-8000-000000000000", valor: "entusiasma" }, 404);
  e = await accion("reaccion", { tarjeta_id: t1.id, valor: "desanimaria" });
  assert.equal(e.ranking.find((f) => f.id === "der").ajuste, der0 - 8);
  const nombreDer = e.ranking.find((f) => f.id === "der").nombre;
  assert.ok(e.mensajes.some((m) => m.rol === "sistema" && m.texto === `${nombreDer} −8`), "evento de ranking");
  assert.equal(e.siguiente.objetivo.tipo, "porque");
  assert.equal(e.siguiente.pregunta, "¿Por qué te desanimaría?");
  e = await sug(e, "porque_1");
  l = e.lienzo.fase2;
  assert.equal(l.tarjetas[0].porque, "No te ves haciendo eso todos los días");
  assert.equal(l.tarjetas[0].reaccion.valor, "desanimaria");
  paso("reacción obligatoria (−8 al ranking) y su porqué como versión nueva con el mismo valor");

  const prog = l.progreso.hechos;
  e = await accion("reaccion", { tarjeta_id: t3.id, valor: "entusiasma" });
  assert.equal(e.ranking.find((f) => f.id === "der").ajuste, der0 - 3, "la opcional suma al puntaje");
  assert.equal(e.lienzo.fase2.progreso.hechos, prog, "pero no cuenta para el progreso");
  assert.equal(e.siguiente.objetivo.tipo, "reaccion");
  assert.equal(e.siguiente.objetivo.tarjeta_id, t2.id, "y no se pregunta su porqué");
  e = await accion("reaccion", { tarjeta_id: t2.id, valor: "aceptaria" });
  e = await sug(e, "no_decir");
  assert.equal(e.siguiente.objetivo.tipo, "eje");
  const eje = e.siguiente.objetivo.eje;
  e = await sug(e, e.siguiente.sugerencias[0].id);
  assert.equal(e.lienzo.fase2.eje.eje, eje);
  assert.ok(e.lienzo.fase2.eje.nota, "«Lo que dijiste al ver esta carrera»");
  paso("tarjeta opcional suma pero no pide porqué; eje del foco");

  const notaT1 = e.lienzo.fase2.tarjetas[0].reaccion;
  const derAntesEdit = e.ranking.find((f) => f.id === "der").ajuste;
  e = await accion("editar_nota", { nota_id: notaT1.id, valor: "entusiasma" });
  const t1b = e.lienzo.fase2.tarjetas[0];
  assert.equal(t1b.reaccion.valor, "entusiasma");
  assert.equal(t1b.reaccion.origen, "participante");
  assert.equal(t1b.porque, "No te ves haciendo eso todos los días", "editar el valor conserva el texto");
  assert.ok(e.ranking.find((f) => f.id === "der").ajuste > derAntesEdit, "pasar de «me desanimaría» a «me entusiasma» sube a Derecho");
  paso("editar el valor de una reacción recalcula el ranking");

  const errFin = await accion("terminar", {}, 400);
  assert.ok(errFin.faltan.length > 0);
  assert.equal(e.siguiente.objetivo.tipo, "otro_foco");
  e = await sug(e, "vamos");
  assert.equal(e.foco_actual, civil.id);
  // Con datos reales, Ingeniería Civil ya tiene tarjetas propias; antes usaba las de su familia.
  assert.ok(e.lienzo.fase2.tarjetas.length > 0, "Ingeniería Civil tiene tarjetas (propias o de su familia)");
  paso("terminar con pendientes 400; «Vamos» cambia de foco; respaldo de tarjetas de familia");

  // Volver a la fase 1 y añadir una carrera: también falta para cerrar.
  e = await accion("ir_fase", { fase: 1 });
  const enf = (await buscar("Enfermería")).find((c) => c.nombre === "Enfermería");
  e = await accion("agregar_carrera", { carrera_id: enf.id });
  assert.ok(e.avance.fase2.faltan.some((f) => f.objetivo.tipo === "motivo"));
  e = await sug(e, "motivo_2");
  e = await accion("quitar_carrera", { carrera_id: enf.id });
  assert.equal((await notasDb((q) => q.eq("tipo", "motivo_carrera").eq("carrera_id", enf.id).eq("activa", true))).length, 0);
  await accion("quitar_carrera", { carrera_id: enf.id }, 400);
  e = await accion("ir_fase", { fase: 2 });
  paso("volver a la fase 1: una carrera nueva cuenta para cerrar; quitarla desactiva su motivo");

  // Completar los focos que quedan con la primera sugerencia o «Me entusiasma».
  for (let i = 0; i < 40 && e.siguiente.objetivo.tipo !== "listo2"; i++) {
    const o = e.siguiente.objetivo;
    if (o.tipo === "reaccion") e = await accion("reaccion", { tarjeta_id: o.tarjeta_id, valor: "entusiasma" });
    else e = await sug(e, e.siguiente.sugerencias[0].id);
  }
  assert.equal(e.siguiente.objetivo.tipo, "listo2");
  assert.ok(e.focos.every((f) => f.completo));
  assert.equal(e.avance.fase2.ok, true);
  assert.equal(e.cierre, null, "el cierre llega al completar la fase 3");
  await accion("terminar", {}, 400);
  paso("todos los focos de la fase 2 completos; terminar aún no (falta la fase 3)");

  // ---------- Fase 3 · Abre y elige ----------
  e = await sug(e, "ver_otras");
  assert.equal(e.fase, 3);
  const f3 = e.lienzo.fase3;
  assert.ok(f3.sugeridas.length <= 3);
  for (const s of f3.sugeridas) {
    assert.ok(s.razon, "cada sugerida trae su razón");
    assert.ok(!e.carreras_en_mente.some((c) => c.id === s.carrera.id), "no sugiere carreras que ya tenía");
  }
  const idsSugeridas = f3.sugeridas.map((s) => s.carrera.id);
  paso(`fase 3: ${f3.sugeridas.length} sugeridas (origen: ${f3.sugeridas[0]?.origen ?? "ninguna"}) con su razón`);

  e = await accion("ir_fase", { fase: 2 });
  e = await accion("ir_fase", { fase: 3 });
  assert.deepEqual(e.lienzo.fase3.sugeridas.map((s) => s.carrera.id), idsSugeridas);
  paso("volver a la fase 2 y entrar otra vez no recalcula las sugeridas");

  const tx = await accion("texto", { texto: "Me da curiosidad, quiero ver qué tal es" });
  assert.ok(tx.mensajes.some((m) => m.rol === "participante" && m.texto === "Me da curiosidad, quiero ver qué tal es"));
  assert.ok(tx.mensajes.some((m) => m.rol === "ia"), "Rumbo responde (con IA o con el texto de respaldo)");
  await accion("texto", { texto: "   " }, 400);
  e = tx;
  paso(`chat escrito: Rumbo responde (${tx.ia.disponible ? `con IA, quedan ${tx.ia.restantes} llamadas` : "sin IA"}); texto vacío 400`);

  for (let i = 0; i < 40 && !["finalistas", "listo3"].includes(e.siguiente.objetivo.tipo); i++) {
    const o = e.siguiente.objetivo;
    if (o.tipo === "reaccion") e = await accion("reaccion", { tarjeta_id: o.tarjeta_id, valor: "entusiasma" });
    else e = await sug(e, e.siguiente.sugerencias[0].id);
  }
  assert.equal(e.siguiente.objetivo.tipo, "finalistas");
  assert.ok(e.focos.every((f) => f.completo && f.sugerida));
  await accion("terminar", {}, 400);
  paso("las sugeridas se revisan con tarjetas, porqué y eje; sin balanza no se puede terminar");

  const cands = e.lienzo.fase3.candidatas;
  assert.ok(cands.length >= 2);
  e = await accion("finalista", { carrera_id: cands[0].id, valor: true });
  await accion("finalista", { carrera_id: cands[0].id, valor: true }, 400);
  await accion("finalista", { carrera_id: "00000000-0000-4000-8000-000000000000", valor: true }, 400);
  e = await accion("finalista", { carrera_id: cands[1].id, valor: true });
  assert.equal(e.lienzo.fase3.balanza.elegidas, 2);
  assert.equal(e.siguiente.objetivo.tipo, "listo3");
  paso("balanza: 2 finalistas; repetida o ajena 400");
  assert.equal(e.cierre, null, "el cierre llega al completar la fase 4");
  await accion("terminar", {}, 400);

  // ---------- Fase 4 · Pon en la balanza ----------
  e = await sug(e, "balanza");
  assert.equal(e.fase, 4);
  const f4 = e.lienzo.fase4;
  assert.equal(f4.filas.length, 2);
  assert.deepEqual(f4.filas.map((f) => f.carrera.id), [cands[0].id, cands[1].id]);
  for (const f of f4.filas) assert.ok("duracion" in f.datos && "pension" in f.datos, "cada finalista trae sus datos (o null)");
  assert.equal(e.siguiente.objetivo.tipo, "prioridades");
  await accion("prioridades", { lista: ["costo", "gusto", "afinidad", "duracion"] }, 400);
  e = await accion("prioridades", { lista: ["gusto", "cercania"] });
  assert.deepEqual(e.lienzo.fase4.prioridades, ["gusto", "cercania"]);
  assert.equal(e.siguiente.objetivo.tipo, "eleccion");
  paso("fase 4: comparativa de las finalistas; hasta 3 prioridades");

  await accion("elegir", { carrera_id: "00000000-0000-4000-8000-000000000000", rol: "primera" }, 400);
  e = await accion("elegir", { carrera_id: cands[0].id, rol: "primera" });
  await accion("elegir", { carrera_id: cands[0].id, rol: "plan_b" }, 400);
  e = await accion("elegir", { carrera_id: cands[1].id, rol: "plan_b" });
  assert.equal(e.lienzo.fase4.eleccion, cands[0].id);
  assert.equal(e.lienzo.fase4.plan_b, cands[1].id);
  // Subir el plan B a primera opción deja el plan B libre.
  e = await accion("elegir", { carrera_id: cands[1].id, rol: "primera" });
  assert.equal(e.lienzo.fase4.plan_b, null);
  e = await accion("elegir", { carrera_id: cands[0].id, rol: "plan_b" });
  assert.equal(e.siguiente.objetivo.tipo, "porque_eleccion");
  paso("primera opción y plan B; no pueden ser la misma; subir el plan B lo libera");

  e = await sug(e, "eleccion_1");
  assert.ok(e.lienzo.fase4.nota_eleccion?.resumen);
  e = await accion("porque_eleccion", { resumen: "Es la que más me entusiasmó y está cerca de casa" });
  assert.equal(e.lienzo.fase4.nota_eleccion.origen, "participante");
  assert.equal(e.siguiente.objetivo.tipo, "listo4");
  paso("por qué la primera opción: con la sugerencia y escrito por el alumno");
  assert.equal(e.cierre, null, "el cierre llega al completar la fase 5");
  await accion("terminar", {}, 400);

  // ---------- Fase 5 · Tu plan ----------
  e = await sug(e, "plan");
  assert.equal(e.fase, 5);
  let f5 = e.lienzo.fase5;
  assert.deepEqual(f5.opciones.map((o) => [o.rol, o.carrera.id]), [["primera", cands[1].id], ["plan_b", cands[0].id]]);
  assert.ok(f5.pasos.some((p) => p.id === "financiamiento"), "siempre hay un paso de financiamiento");
  const primera = f5.opciones[0];
  if (primera.ofertas.length) {
    assert.equal(e.siguiente.objetivo.tipo, "universidad");
    await accion("universidad", { rol: "primera", oferta_id: "00000000-0000-4000-8000-000000000000" }, 400);
    e = await accion("universidad", { rol: "primera", oferta_id: primera.ofertas[0].oferta_id });
    f5 = e.lienzo.fase5;
    assert.equal(f5.opciones[0].elegida, primera.ofertas[0].oferta_id);
    assert.equal(f5.pasos[0].id, "admision");
  }
  assert.equal(e.siguiente.objetivo.tipo, "primer_paso");
  await accion("texto", { texto: "¿Qué debería preguntar en la oficina de admisión?" });
  e = await sug(e, "paso_web");
  assert.equal(e.lienzo.fase5.primer_paso, "Revisar la web de admisión de la universidad");
  e = await accion("primer_paso", { texto: "Revisar el cronograma de admisión esta semana" });
  assert.equal(e.siguiente.objetivo.tipo, "listo5");
  paso(`fase 5: plan con ${primera.ofertas.length} universidades para la primera opción, pasos y primer paso`);

  // La encuesta aún no se puede enviar: la guía no está terminada.
  const sus = { evaluacion_id: ev, respuestas: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2], utilidad: 4 };
  const sinGuia = await pedir("POST", "/api/encuesta", sus, 409);
  assert.equal(sinGuia.paso, "guia");
  assert.equal((await pedir("GET", `/api/encuesta?evaluacion=${ev}`)).guia_terminada, false);
  paso("la encuesta exige terminar la guía (409)");

  const top1Test = e.lienzo.fase1.familias[0].nombre;
  const top3 = e.ranking.slice(0, 3).map((f) => f.nombre);
  assert.ok(
    e.cierre.texto.startsWith(
      `Empezaste con Derecho e Ingeniería Civil. Tu test apuntaba a ${top1Test}. Después de conocer la realidad, tus familias más afines son ${top3[0]}, ${top3[1]} y ${top3[2]}. Pusiste en la balanza `,
    ),
    e.cierre.texto,
  );
  assert.ok(e.cierre.texto.includes(`tu primera opción es ${cands[1].nombre} y tu plan B, ${cands[0].nombre}.`), e.cierre.texto);
  assert.ok(e.cierre.texto.endsWith("Tu primer paso: Revisar el cronograma de admisión esta semana."), e.cierre.texto);
  assert.ok(e.ranking.every((f) => f.ajuste >= -15 && f.ajuste <= 10), "ajuste acotado a [−15, +10]");
  paso("fase 5 completa; cierre con la primera opción, el plan B, la universidad y el primer paso");

  e = await sug(e, "terminar");
  assert.equal(e.terminada, true);
  assert.equal(e.redirigir, "/participar/encuesta");
  await accion("residencia", { provincia: "1301" }, 409);
  const { data: s } = await db.from("guia_sesion").select("*").eq("evaluacion_id", ev).single();
  assert.ok(s.terminada_at);
  paso("terminar marca terminada_at y redirige a la encuesta; después, 409");

  // ---------- Encuesta SUS ----------
  assert.equal((await pedir("GET", `/api/encuesta?evaluacion=${ev}`)).guia_terminada, true);
  const fin = await pedir("POST", "/api/encuesta", sus, 201);
  assert.ok(fin.codigo, "la encuesta devuelve el código anónimo");
  const { data: evFin } = await db.from("evaluacion").select("estado, top1_familia_id, codigo_holland").eq("id", ev).single();
  assert.equal(evFin.estado, "completa");
  assert.ok(evFin.top1_familia_id && evFin.codigo_holland);
  await pedir("POST", "/api/encuesta", sus, 409);
  paso(`encuesta SUS enviada (código ${fin.codigo}); la evaluación queda completa; reenviar 409`);

  const { data: mensajes } = await db.from("mensaje_guia").select("rol, texto, fase").eq("evaluacion_id", ev).order("created_at");
  if (VER_CHAT) for (const m of mensajes) console.log(`    [${m.fase}·${m.rol.padEnd(12)}] ${m.texto}`);
  const { data: todas } = await db.from("nota_alumno").select("activa, origen").eq("evaluacion_id", ev);
  console.log(`\n✓ Recorrido completo: ${pasos} pasos, ${mensajes.length} mensajes (${mensajes.filter((m) => m.rol === "sistema").length} de sistema), ${todas.length} notas (${todas.filter((x) => x.activa).length} activas).`);
} catch (err) {
  console.error(`\n✗ ${err.message}`);
  process.exitCode = 1;
} finally {
  // Limpieza: el participante (evaluación, sesión, mensajes y notas en cascada) y las tarjetas extra.
  if (participanteId) {
    const { error } = await db.from("participante").delete().eq("id", participanteId);
    console.log(error ? `⚠ No se pudo borrar el participante ${participanteId}: ${error.message}` : "Participante de prueba borrado.");
  }
  const { data: borradas, error } = await db.from("tarjeta_realidad").delete().like("ref_externa", `${PREFIJO_EXTRA}%`).select("id");
  console.log(error ? `⚠ No se pudieron borrar las tarjetas extra: ${error.message}` : `Tarjetas extra borradas: ${borradas.length}.`);
}
