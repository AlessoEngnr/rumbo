// Siembra hechos y tarjetas de PRUEBA para desarrollar la guía (HU10/HU11) sin esperar los datos del equipo.
// Todo lleva ref_externa con el prefijo PRUEBA- y se borra con scripts/borrar-guia-prueba.mjs.
// Pasa por el mismo validador que scripts/cargar-hechos.mjs, así que también lo ejercita.
//
// ⚠ Las cifras son de PRUEBA (salvo el rango de Medicina, que viene del prototipo): no son datos verificados.
//
// Crea:
//   - perfil_* de las 8 familias (48 hechos; lo que el prototipo no define queda en 'mixto')
//   - 2 tarjetas por familia (duro y engancha)
//   - Medicina Humana, Derecho, Enfermería y Nutrición: 2 tarjetas cada una, ingreso_egresados,
//     servicio_post_egreso (las de salud: SERUMS) y duracion_anios de sus ofertas en La Libertad
//
// Uso (en la raíz del proyecto):
//   node --env-file=.env.local scripts/sembrar-guia-prueba.mjs --dry-run   → solo valida
//   node --env-file=.env.local scripts/sembrar-guia-prueba.mjs             → siembra (idempotente)

import { createClient } from "@supabase/supabase-js";
import { PREFIJO_PRUEBA as P, cargarContexto, importar, imprimirResultados } from "./lib/hechos-tarjetas.mjs";

const DRY_RUN = process.argv.includes("--dry-run");
const DEPARTAMENTO = "LA LIBERTAD";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error("✗ Faltan SUPABASE_URL o SUPABASE_SECRET_KEY. Ejecuta con --env-file=.env.local.");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// ---------- Perfiles de las familias (del prototipo, docs/prototipo/rumbo-guia-prototipo.html) ----------
const PERFILES = {
  sal: { estudios: "largos_ok", lugar: "dispuesto_mudarse", horario: "mixto", personas: "personas_ok" },
  nat: { personas: "datos_cosas", horario: "predecible" },
  ing: { horario: "predecible", personas: "datos_cosas" },
  soc: { personas: "personas_ok" },
  edu: { horario: "predecible", personas: "personas_ok" },
  art: { ingresos: "altos_con_riesgo", autonomia: "decidir_solo" },
  der: { personas: "personas_ok" },
  neg: { ingresos: "altos_con_riesgo" },
};
const EJES = {
  estudios:  { n: "Duración de los estudios", cortos: "carreras más bien cortas", largos_ok: "carreras largas", mixto: "depende de la carrera" },
  ingresos:  { n: "Ingresos", estables: "más bien estables", altos_con_riesgo: "se puede ganar más, con más riesgo", mixto: "depende del trabajo" },
  lugar:     { n: "Lugar de trabajo", cerca_familia: "se puede trabajar cerca de casa", dispuesto_mudarse: "suele pedir mudarse", mixto: "depende del trabajo" },
  horario:   { n: "Horario", predecible: "predecible", variable_ok: "turnos u horarios variables", mixto: "depende del trabajo" },
  personas:  { n: "Trato con personas", personas_ok: "mucho trato con personas", datos_cosas: "más trabajo con datos, cosas o ideas", mixto: "depende del trabajo" },
  autonomia: { n: "Autonomía", instrucciones_claras: "tareas con instrucciones claras", decidir_solo: "mucho margen para decidir", mixto: "depende del trabajo" },
};

const hecho = (ref, atributo, tipo, entidad, valor, texto_corto, fuente, extra = {}) => ({
  ref_externa: `${P}${ref}`, atributo_clave: atributo, entidad_tipo: tipo, entidad_ref: entidad, valor: JSON.stringify(valor),
  texto_corto, cita: "", fuente_clave: fuente, url: "", fecha_fuente: "", vence_el: "", verificado_por: "semilla de prueba", ...extra,
});
const hechos = [];
for (const [familia, perfil] of Object.entries(PERFILES)) {
  for (const [eje, etiquetas] of Object.entries(EJES)) {
    const valor = perfil[eje] ?? "mixto";
    hechos.push(hecho(`H-${familia.toUpperCase()}-PERFIL-${eje.toUpperCase()}`, `perfil_${eje}`, "familia", familia, valor, `${etiquetas.n}: ${etiquetas[valor]}`, "equipo_rumbo"));
  }
}

// ---------- Las 4 carreras de prueba ----------
const PONTE = { url: "https://ponteencarrera.minedu.gob.pe", fecha_fuente: "2020-12-31" };
const MINSA = { url: "https://www.gob.pe/minsa", fecha_fuente: "2024-01-01" };
const CARRERAS = [
  { cod: "MED", nombre: "Medicina Humana", anios: 7, ingreso: [930, 6100], serums: true },
  { cod: "DER", nombre: "Derecho", anios: 6, ingreso: [1100, 5200], serums: false },
  { cod: "ENF", nombre: "Enfermería", anios: 5, ingreso: [1000, 3500], serums: true },
  { cod: "NUT", nombre: "Nutrición", anios: 5, ingreso: [950, 3000], serums: true },
];
const miles = (n) => (n >= 1000 ? `${Math.floor(n / 1000)} ${String(n % 1000).padStart(3, "0")}` : String(n));
for (const c of CARRERAS) {
  const [min, max] = c.ingreso;
  hechos.push(hecho(`H-${c.cod}-INGRESO`, "ingreso_egresados", "carrera", c.nombre, { min, max }, `S/ ${miles(min)} – ${miles(max)} al mes`, "ponte_en_carrera",
    { ...PONTE, cita: `De S/${miles(min)} a S/${miles(max)}` }));
  if (c.serums) {
    hechos.push(hecho(`H-${c.cod}-SERUMS`, "servicio_post_egreso", "carrera", c.nombre, "SERUMS · 12 meses", "SERUMS: 12 meses de servicio al titularte", "minsa", MINSA));
  }
}
// duracion_anios de cada oferta de esas carreras en La Libertad (se referencian por id)
const { data: ofertas, error } = await db.from("v_catalogo").select("oferta_id, carrera, siglas")
  .in("carrera", CARRERAS.map((c) => c.nombre)).eq("departamento", DEPARTAMENTO).order("oferta_id");
if (error) { console.error(`✗ No se pudo leer v_catalogo: ${error.message}`); process.exit(1); }
for (const o of ofertas) {
  const c = CARRERAS.find((x) => x.nombre === o.carrera);
  hechos.push(hecho(`H-${c.cod}-DURACION-${o.oferta_id.slice(0, 8)}`, "duracion_anios", "oferta", o.oferta_id, c.anios, `${c.anios} años`, "web_universidad"));
}

// ---------- Tarjetas ----------
// Reglas (data/plantillas/README.md): máx. 3 frases, un solo dato (en hechos_refs), segunda persona, sin asustar.
const tarjeta = (ref, familia, carrera, tipo, titulo, texto, eje = "", hechos_refs = "") => ({
  ref_externa: `${P}${ref}`, familia, carrera, tipo, titulo, texto, eje, hechos_refs, orden: tipo === "duro" ? "1" : "2",
});
const tarjetas = [
  // Por familia (respaldo cuando la carrera no tiene tarjetas propias)
  tarjeta("T-SAL-D", "sal", "", "duro", "Guardias y turnos", "En salud la atención no se detiene de noche ni en feriados. Los primeros años suelen tocarte los turnos menos cómodos.", "horario"),
  tarjeta("T-SAL-E", "sal", "", "engancha", "Ver mejorar a alguien", "Ves de cerca cómo una persona se recupera gracias a lo que hiciste.", "personas"),
  tarjeta("T-NAT-D", "nat", "", "duro", "Mucho ensayo y error", "Un experimento puede fallar muchas veces antes de dar un resultado. Necesitas paciencia y orden para registrarlo todo."),
  tarjeta("T-NAT-E", "nat", "", "engancha", "Descubrir cómo funciona algo", "Trabajas con preguntas que nadie ha respondido todavía. A veces tu laboratorio es el campo, el mar o la selva.", "lugar"),
  tarjeta("T-ING-D", "ing", "", "duro", "La base es matemática", "Los primeros ciclos son de matemática y física, y son exigentes. Muchos los sienten como un filtro.", "estudios"),
  tarjeta("T-ING-E", "ing", "", "engancha", "Ver funcionar lo que diseñaste", "Un programa, una máquina o una obra que pensaste termina usándose de verdad.", "autonomia"),
  tarjeta("T-SOC-D", "soc", "", "duro", "Resultados que tardan", "Los cambios en una persona o en una comunidad toman tiempo. Muchas veces no verás enseguida el fruto de tu trabajo."),
  tarjeta("T-SOC-E", "soc", "", "engancha", "Escuchar historias", "Tu trabajo empieza conversando con la gente y entendiendo su realidad.", "personas"),
  tarjeta("T-EDU-D", "edu", "", "duro", "Trabajo fuera del aula", "Preparar clases, corregir y atender a los padres muchas veces se hace fuera del horario de clase.", "horario"),
  tarjeta("T-EDU-E", "edu", "", "engancha", "Ver que alguien aprende", "Pocas cosas se comparan con ver a un alumno entender algo que antes le costaba.", "personas"),
  tarjeta("T-ART-D", "art", "", "duro", "Ingresos que varían", "Muchos trabajan por proyecto o por su cuenta. Hay meses buenos y meses flojos.", "ingresos"),
  tarjeta("T-ART-E", "art", "", "engancha", "Tu sello en lo que haces", "Cada proyecto es distinto y tienes espacio para proponer tus propias ideas.", "autonomia"),
  tarjeta("T-DER-D", "der", "", "duro", "Plazos que no esperan", "Los procesos tienen plazos estrictos. Hay que cumplirlos aunque se junte mucho trabajo.", "horario"),
  tarjeta("T-DER-E", "der", "", "engancha", "Argumentar con razones", "Tu trabajo es encontrar el argumento que convence, apoyado en las normas."),
  tarjeta("T-NEG-D", "neg", "", "duro", "Metas cada mes", "En muchas empresas te miden por metas mensuales. Hay épocas de bastante presión, como los cierres.", "ingresos"),
  tarjeta("T-NEG-E", "neg", "", "engancha", "Hacer crecer algo", "Puedes ver cómo un negocio crece gracias a tus decisiones. Algunos terminan creando su propia empresa.", "autonomia"),
  // Por carrera (Medicina y Derecho, del prototipo)
  tarjeta("T-MED-D", "sal", "Medicina Humana", "duro", "Un año lejos de casa",
    "Al titularte haces el SERUMS: 12 meses de servicio, normalmente en una zona rural o alejada. Es obligatorio para trabajar en el sector público y para postular a una especialidad.",
    "lugar", `${P}H-MED-SERUMS`),
  tarjeta("T-MED-E", "sal", "Medicina Humana", "engancha", "Resolver lo que nadie entiende",
    "Gran parte del trabajo es investigar: juntar síntomas, pruebas e historia para llegar a un diagnóstico."),
  tarjeta("T-DER-CAR-D", "der", "Derecho", "duro", "Más papel que juicios",
    "Buena parte del trabajo es leer expedientes y redactar escritos con plazos estrictos. Los juicios como los de las series son una parte pequeña.", "personas"),
  tarjeta("T-DER-CAR-E", "der", "Derecho", "engancha", "Defender a alguien",
    "Cuando un caso sale bien, cambiaste la situación de una persona o de una familia.", "personas"),
  tarjeta("T-ENF-D", "sal", "Enfermería", "duro", "Turnos de noche y feriados",
    "En los hospitales se trabaja por turnos, también de noche, en fines de semana y en feriados. Al inicio casi nunca eliges tu horario.", "horario"),
  tarjeta("T-ENF-E", "sal", "Enfermería", "engancha", "Estar cuando más se necesita",
    "Eres quien pasa más tiempo con el paciente: lo cuidas, lo vigilas y le explicas qué está pasando.", "personas"),
  tarjeta("T-NUT-D", "sal", "Nutrición", "duro", "Cambiar hábitos cuesta",
    "Puedes armar el mejor plan, pero muchas personas no lo siguen. Gran parte del trabajo es acompañar con paciencia y volver a intentarlo.", "personas"),
  tarjeta("T-NUT-E", "sal", "Nutrición", "engancha", "Prevenir antes que curar",
    "Con la alimentación se previenen muchas enfermedades. Tu trabajo puede evitar que alguien llegue al hospital."),
];

// ---------- Importar con el mismo validador que los CSV ----------
const comoFilas = (xs) => xs.map((datos, i) => ({ linea: i + 1, datos, sobrantes: false }));
try {
  const ctx = await cargarContexto(db);
  const resultados = await importar({ db, ctx, hechos: comoFilas(hechos), tarjetas: comoFilas(tarjetas), dryRun: DRY_RUN, nombreHechos: "hechos (semilla)", nombreTarjetas: "tarjetas (semilla)" });
  imprimirResultados(resultados, { dryRun: DRY_RUN });
  const rechazados = resultados.filter((r) => r.resultado === "rechazado").length;
  if (rechazados) { console.error(`\n✗ ${rechazados} filas de la semilla fueron rechazadas (ver la tabla).`); process.exitCode = 1; }
  else console.log(`\n✓ Semilla de prueba ${DRY_RUN ? "validada" : "cargada"}. Para borrarla: node --env-file=.env.local scripts/borrar-guia-prueba.mjs`);
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
