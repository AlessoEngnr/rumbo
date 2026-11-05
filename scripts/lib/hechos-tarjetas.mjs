// Validación e importación de hechos y tarjetas de realidad (HU10, sección 13 de docs/guia-ia.md).
// La usan scripts/cargar-hechos.mjs (CSV de Damer) y scripts/sembrar-guia-prueba.mjs (datos PRUEBA-).
//
// Flujo de importar():
//   1. Valida cada fila de hechos. Las que pasan se guardan (upsert por ref_externa) como
//      'aprobado', creado_por 'humano', verificado_el = ahora.
//   2. Valida cada fila de tarjetas. Sus hechos_refs pueden apuntar a hechos aprobados de la base
//      o a hechos aceptados en esta misma corrida.
//   3. Devuelve una fila de resultado por fila del CSV: insertado, actualizado o rechazado (con motivos).
// Una fila con error no se guarda, pero no detiene a las demás.

import { readFileSync } from "node:fs";

export const PREFIJO_PRUEBA = "PRUEBA-";
export const COLUMNAS_HECHOS = ["ref_externa", "atributo_clave", "entidad_tipo", "entidad_ref", "valor", "texto_corto", "cita", "fuente_clave", "url", "fecha_fuente", "vence_el", "verificado_por"];
export const COLUMNAS_TARJETAS = ["ref_externa", "familia", "carrera", "tipo", "titulo", "texto", "eje", "hechos_refs", "orden"];
// Grupos de carreras con nombres casi iguales (data/catalogo/grupos-carrera.csv).
export const COLUMNAS_GRUPOS = ["grupo", "carrera_id", "nombre"];
const ENTIDADES = ["familia", "carrera", "institucion", "oferta", "programa"];
const EJES = ["estudios", "ingresos", "lugar", "horario", "personas", "autonomia"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const MAX_FRASES = 3;

// ---------- CSV (RFC 4180; acepta , o ;) con el número de línea donde empieza cada fila ----------
export function parsearCsv(texto) {
  texto = texto.replace(/^﻿/, "");
  const primera = texto.split(/\r?\n/, 1)[0];
  const sep = !primera.includes(",") && primera.includes(";") ? ";" : ",";
  const filas = [];
  let fila = [], campo = "", comillas = false, linea = 1, inicio = 1;
  const cerrarFila = () => { fila.push(campo); filas.push({ linea: inicio, celdas: fila }); fila = []; campo = ""; };
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else { if (ch === "\n") linea++; campo += ch; }
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      cerrarFila();
      linea++; inicio = linea;
    } else campo += ch;
  }
  if (campo !== "" || fila.length) cerrarFila();
  const utiles = filas.filter((f) => f.celdas.some((c) => c.trim() !== ""));
  if (!utiles.length) return { cabecera: [], filas: [] };
  const cabecera = utiles[0].celdas.map((c) => c.trim());
  return {
    cabecera,
    filas: utiles.slice(1).map((f) => ({
      linea: f.linea,
      sobrantes: f.celdas.length > cabecera.length && f.celdas.slice(cabecera.length).some((c) => c.trim() !== ""),
      datos: Object.fromEntries(cabecera.map((c, j) => [c, (f.celdas[j] ?? "").trim()])),
    })),
  };
}

// Lee un CSV y revisa que tenga las columnas esperadas. Devuelve { filas, avisos } o lanza un Error.
export function leerCsv(ruta, columnas) {
  const { cabecera, filas } = parsearCsv(readFileSync(ruta, "utf8"));
  const faltan = columnas.filter((c) => !cabecera.includes(c));
  if (faltan.length) throw new Error(`${ruta}: faltan las columnas ${faltan.join(", ")}. La cabecera debe ser: ${columnas.join(",")}`);
  const extra = cabecera.filter((c) => !columnas.includes(c));
  const avisos = extra.length ? [`${ruta}: se ignoran las columnas ${extra.join(", ")}`] : [];
  return { filas, avisos };
}

// ---------- Utilidades ----------
export const normalizar = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
export const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const sumarDias = (iso, dias) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
function fechaValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const urlValida = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
const claveEntidad = (r) =>
  r.familia_id ? `f:${r.familia_id}` : r.carrera_id ? `c:${r.carrera_id}` : r.institucion_codigo ? `i:${r.institucion_codigo}`
  : r.oferta_id ? `o:${r.oferta_id}` : r.programa_id ? `p:${r.programa_id}` : null;
const listar = (xs, n = 4) => xs.slice(0, n).join("; ") + (xs.length > n ? `; y ${xs.length - n} más` : "");
// Cuenta frases: cortes en . ! ? … seguidos de espacio o fin. «S/ 3.107» no corta (no hay espacio).
const contarFrases = (t) => t.trim().split(/(?<=[.!?…])\s+/).filter((f) => f.trim()).length;

// ---------- Contexto: lo que hace falta de la base para validar ----------
// Recibe filas crudas (de la base o de una prueba) y arma índices de búsqueda.
// grupos: filas { grupo, carrera_id } de grupos-carrera.csv (opcional).
export function crearContexto({ atributos, fuentes, familias, carreras, instituciones, ofertas, programas, hechos = [], tarjetas = [], grupos = [], hoy = hoyLima() }) {
  const instPorCodigo = new Map(instituciones.map((i) => [i.codigo, i]));
  const visible = (i) => i && i.activo !== false && i.licenciada !== false;
  const ctx = {
    hoy,
    atributos: new Map(atributos.map((a) => [a.clave, a])),
    fuentes: new Map(fuentes.map((f) => [f.clave, f])),
    familias,
    carreras,
    instituciones,
    instPorCodigo,
    ofertas: ofertas.map((o) => ({ ...o, inst: instPorCodigo.get(o.institucion_codigo), visible: o.activo !== false && visible(instPorCodigo.get(o.institucion_codigo)) })),
    programas,
    carreraPorId: new Map(carreras.map((c) => [c.id, c])),
    // ref_externa → { id, estado, clave } de los hechos que ya están en la base
    hechosPorRef: new Map(),
    // `${atributo}|${entidad}` → ref_externa del hecho aprobado (para el índice único parcial)
    aprobados: new Map(),
    tarjetasPorRef: new Set(tarjetas.map((t) => t.ref_externa).filter(Boolean)),
    // nombre normalizado del grupo → { nombre, carreraIds }
    grupos: new Map(),
  };
  for (const g of grupos) {
    const clave = normalizar(g.grupo);
    if (!clave || !g.carrera_id) continue;
    if (!ctx.grupos.has(clave)) ctx.grupos.set(clave, { nombre: g.grupo.trim(), carreraIds: [] });
    const ids = ctx.grupos.get(clave).carreraIds;
    const id = g.carrera_id.trim().toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  for (const h of hechos) {
    const clave = claveEntidad(h);
    if (h.ref_externa) ctx.hechosPorRef.set(h.ref_externa, { id: h.id, estado: h.estado, clave: `${h.atributo_clave}|${clave}` });
    if (h.estado === "aprobado") ctx.aprobados.set(`${h.atributo_clave}|${clave}`, h.ref_externa ?? h.id);
  }
  return ctx;
}

async function leerTodo(db, tabla, columnas) {
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from(tabla).select(columnas).order(columnas.split(",")[0].trim()).range(desde, desde + 999);
    if (error) throw new Error(`No se pudo leer ${tabla}: ${error.message}`);
    filas.push(...data);
    if (data.length < 1000) return filas;
  }
}

export async function cargarContexto(db, { grupos = [] } = {}) {
  const [atributos, fuentes, familias, carreras, instituciones, ofertas, programas, hechos, tarjetas] = await Promise.all([
    leerTodo(db, "atributo", "clave, aplica_a, tipo_valor, opciones, vigencia_dias, fuentes_permitidas"),
    leerTodo(db, "fuente", "clave, id, activa"),
    leerTodo(db, "familia_carrera", "id, nombre"),
    leerTodo(db, "carrera", "id, nombre, nombre_sunedu, familia_id, activo"),
    leerTodo(db, "institucion", "codigo, nombre, siglas, activo, licenciada"),
    leerTodo(db, "oferta", "id, carrera_id, institucion_codigo, departamento, codigo_local, nombre_filial, horario, activo"),
    leerTodo(db, "programa_financiamiento", "id, clave"),
    leerTodo(db, "hecho", "id, ref_externa, atributo_clave, estado, familia_id, carrera_id, institucion_codigo, oferta_id, programa_id"),
    leerTodo(db, "tarjeta_realidad", "id, ref_externa"),
  ]);
  return crearContexto({ atributos, fuentes, familias, carreras, instituciones, ofertas, programas, hechos, tarjetas, grupos });
}

// ---------- Resolver referencias del catálogo a un solo id ----------
// Cada resolver devuelve { id } o { error }.
function unico(candidatos, texto, que, describir) {
  if (candidatos.length === 1) return { id: candidatos[0] };
  if (!candidatos.length) return { error: `no hay ${que} «${texto}»` };
  return { error: `«${texto}» coincide con ${candidatos.length} ${que}s: ${listar(candidatos.map(describir))}` };
}

export function resolverFamilia(ctx, texto) {
  const n = normalizar(texto);
  const c = ctx.familias.filter((f) => normalizar(f.id) === n || normalizar(f.nombre) === n);
  const r = unico(c.map((f) => f.id), texto, "familia", (id) => id);
  if (r.error && !c.length) r.error += ` (usa una de: ${ctx.familias.map((f) => f.id).join(", ")})`;
  return r;
}

function carrerasPorNombre(ctx, texto) {
  const n = normalizar(texto);
  return ctx.carreras.filter((c) => normalizar(c.nombre) === n || normalizar(c.nombre_sunedu) === n);
}

export function resolverCarrera(ctx, texto) {
  if (UUID.test(texto)) {
    const c = ctx.carreraPorId.get(texto.toLowerCase());
    if (!c) return { error: `no hay ninguna carrera con id ${texto}` };
    if (c.activo === false) return { error: `la carrera «${c.nombre}» está inactiva en el catálogo` };
    return { id: c.id };
  }
  const todas = carrerasPorNombre(ctx, texto);
  const activas = todas.filter((c) => c.activo !== false);
  if (!activas.length && todas.length) return { error: `la carrera «${todas[0].nombre}» está inactiva en el catálogo` };
  return unico(activas.map((c) => c.id), texto, "carrera", (id) => `${ctx.carreraPorId.get(id).nombre} (${id})`);
}

function coincideInstitucion(i, n) {
  return i && (normalizar(i.codigo) === n || (i.siglas && normalizar(i.siglas) === n) || normalizar(i.nombre) === n);
}

export function resolverInstitucion(ctx, texto) {
  const n = normalizar(texto);
  const c = ctx.instituciones.filter((i) => coincideInstitucion(i, n));
  return unico(c.map((i) => i.codigo), texto, "universidad", (codigo) => `${ctx.instPorCodigo.get(codigo).nombre} (${codigo})`);
}

// Oferta: su id, o «carrera | universidad | departamento | local». Universidad = código, siglas o nombre.
// Local = codigo_local o nombre de la filial. Departamento y local son opcionales si no hay ambigüedad.
export function resolverOferta(ctx, texto) {
  if (UUID.test(texto)) {
    const o = ctx.ofertas.find((x) => x.id === texto.toLowerCase());
    if (!o) return { error: `no hay ninguna oferta con id ${texto}` };
    if (!o.visible) return { error: `la oferta ${texto} no está activa o su universidad no está licenciada` };
    return { id: o.id };
  }
  const partes = texto.split("|").map((p) => p.trim());
  if (partes.length < 2 || partes.length > 4 || partes.some((p) => !p)) {
    return { error: "para una oferta escribe su id o «carrera | universidad | departamento | local» (departamento y local son opcionales)" };
  }
  const [carTxt, uniTxt, depTxt, locTxt] = partes;
  const carreras = new Set(carrerasPorNombre(ctx, carTxt).filter((c) => c.activo !== false).map((c) => c.id));
  if (!carreras.size) return { error: `no hay ninguna carrera activa «${carTxt}»` };
  const nUni = normalizar(uniTxt);
  let c = ctx.ofertas.filter((o) => o.visible && carreras.has(o.carrera_id) && coincideInstitucion(o.inst, nUni));
  if (depTxt) c = c.filter((o) => normalizar(o.departamento) === normalizar(depTxt));
  if (locTxt) c = c.filter((o) => normalizar(o.codigo_local) === normalizar(locTxt) || normalizar(o.nombre_filial) === normalizar(locTxt));
  if (c.length === 1) return { id: c[0].id };
  if (!c.length) return { error: `no hay ninguna oferta visible de «${carTxt}» en «${uniTxt}»${depTxt ? ` en ${depTxt}` : ""}${locTxt ? `, local ${locTxt}` : ""}` };
  return {
    error: `«${texto}» coincide con ${c.length} ofertas; añade el departamento o el local, o usa su id: ` +
      listar(c.map((o) => `${o.departamento} · local ${o.codigo_local}${o.nombre_filial ? ` (${o.nombre_filial})` : ""} · ${o.horario} → ${o.id}`)),
  };
}

export function resolverPrograma(ctx, texto) {
  const c = ctx.programas.filter((p) => p.id === texto.toLowerCase() || normalizar(p.clave) === normalizar(texto));
  return unico(c.map((p) => p.id), texto, "programa", (id) => id);
}

const RESOLVER = { familia: resolverFamilia, carrera: resolverCarrera, institucion: resolverInstitucion, oferta: resolverOferta, programa: resolverPrograma };
const COLUMNA_ENTIDAD = { familia: "familia_id", carrera: "carrera_id", institucion: "institucion_codigo", oferta: "oferta_id", programa: "programa_id" };

// ---------- Valor según tipo_valor ----------
const esNumero = (x) => typeof x === "number" && Number.isFinite(x);
function validarValor(texto, atributo) {
  if (!texto) return "está vacío";
  let v;
  try { v = JSON.parse(texto); } catch {
    if (atributo.tipo_valor === "texto" || atributo.tipo_valor === "enum") return `no es JSON válido; un texto va entre comillas: "${texto.replace(/"/g, "")}"`;
    if (atributo.tipo_valor === "rango") return 'no es JSON válido; escríbelo así, con comillas en min y max: {"min": 930, "max": 6100}';
    return "no es JSON válido";
  }
  switch (atributo.tipo_valor) {
    case "numero":
      return esNumero(v) && v >= 0 ? null : "debe ser un número (por ejemplo 5 o 5.5)";
    case "rango": {
      if (!v || typeof v !== "object" || Array.isArray(v)) return 'debe ser {"min": número, "max": número}';
      const extra = Object.keys(v).filter((k) => k !== "min" && k !== "max");
      if (extra.length) return `solo lleva min y max (sobra ${extra.join(", ")})`;
      if (!esNumero(v.min) || !esNumero(v.max)) return 'min y max deben ser números: {"min": 930, "max": 6100}';
      return v.min <= v.max ? null : `min (${v.min}) es mayor que max (${v.max})`;
    }
    case "texto":
      return typeof v === "string" && v.trim() ? null : 'debe ser un texto entre comillas: "SERUMS · 12 meses"';
    case "booleano":
      return typeof v === "boolean" ? null : "debe ser true o false";
    case "enum": {
      const opciones = Array.isArray(atributo.opciones) ? atributo.opciones : [];
      if (typeof v !== "string") return `debe ser una de estas opciones, entre comillas: ${opciones.join(", ")}`;
      return opciones.includes(v) ? null : `«${v}» no es una opción válida (${opciones.join(", ")})`;
    }
    default:
      return `tipo_valor desconocido: ${atributo.tipo_valor}`;
  }
}

// ---------- Validar una fila de hechos ----------
// Devuelve { errores: [{columna, motivo}], registro, claveAprobado }
export function validarHecho(ctx, d) {
  const errores = [];
  const err = (columna, motivo) => errores.push({ columna, motivo });
  const vacio = (x) => x == null || x === "";

  if (vacio(d.ref_externa)) err("ref_externa", "está vacío");
  else if (!REF.test(d.ref_externa)) err("ref_externa", "solo letras, números, guion, punto o guion bajo, sin espacios (máx. 60)");

  const atributo = ctx.atributos.get(d.atributo_clave);
  if (vacio(d.atributo_clave)) err("atributo_clave", "está vacío");
  else if (!atributo) err("atributo_clave", `no existe el atributo «${d.atributo_clave}» (hay: ${[...ctx.atributos.keys()].join(", ")})`);

  const tipo = normalizar(d.entidad_tipo);
  let entidadId = null;
  if (!ENTIDADES.includes(tipo)) err("entidad_tipo", `debe ser una de: ${ENTIDADES.join(", ")}`);
  else if (atributo && atributo.aplica_a !== tipo) err("entidad_tipo", `el atributo ${atributo.clave} aplica a ${atributo.aplica_a}, no a ${tipo}`);
  else if (vacio(d.entidad_ref)) err("entidad_ref", "está vacío");
  else {
    const r = RESOLVER[tipo](ctx, d.entidad_ref);
    if (r.error) err("entidad_ref", r.error);
    else entidadId = r.id;
  }

  if (atributo) {
    const e = validarValor(d.valor, atributo);
    if (e) err("valor", e);
  }

  if (vacio(d.texto_corto)) err("texto_corto", "está vacío");
  else if (d.texto_corto.length > 200) err("texto_corto", `tiene ${d.texto_corto.length} caracteres (máx. 200)`);

  const fuente = ctx.fuentes.get(d.fuente_clave);
  if (vacio(d.fuente_clave)) err("fuente_clave", "está vacío");
  else if (!fuente) err("fuente_clave", `no existe la fuente «${d.fuente_clave}» (hay: ${[...ctx.fuentes.keys()].join(", ")})`);
  else if (fuente.activa === false) err("fuente_clave", `la fuente ${d.fuente_clave} está desactivada`);
  else if (atributo?.fuentes_permitidas?.length && !atributo.fuentes_permitidas.includes(d.fuente_clave)) {
    err("fuente_clave", `el atributo ${atributo.clave} solo admite: ${atributo.fuentes_permitidas.join(", ")}`);
  }

  if (!vacio(d.url) && !urlValida(d.url)) err("url", "debe empezar con http:// o https://");

  let fechaFuente = null;
  if (!vacio(d.fecha_fuente)) {
    if (!fechaValida(d.fecha_fuente)) err("fecha_fuente", `«${d.fecha_fuente}» no es una fecha válida (AAAA-MM-DD)`);
    else if (d.fecha_fuente > ctx.hoy) err("fecha_fuente", "es una fecha futura");
    else fechaFuente = d.fecha_fuente;
  }
  // Sin vence_el: vence a los vigencia_dias del atributo, contados desde hoy (la verificación).
  let venceEl = null;
  if (!vacio(d.vence_el)) {
    if (!fechaValida(d.vence_el)) err("vence_el", `«${d.vence_el}» no es una fecha válida (AAAA-MM-DD)`);
    else if (d.vence_el < ctx.hoy) err("vence_el", "ya pasó: el hecho no se mostraría");
    else if (fechaFuente && d.vence_el <= fechaFuente) err("vence_el", "debe ser posterior a fecha_fuente");
    else venceEl = d.vence_el;
  } else if (atributo?.vigencia_dias) venceEl = sumarDias(ctx.hoy, atributo.vigencia_dias);

  if (errores.length) return { errores };
  const registro = {
    ref_externa: d.ref_externa,
    atributo_clave: atributo.clave,
    familia_id: null, carrera_id: null, institucion_codigo: null, oferta_id: null, programa_id: null,
    [COLUMNA_ENTIDAD[tipo]]: entidadId,
    valor: JSON.parse(d.valor),
    texto_corto: d.texto_corto,
    cita: d.cita || null,
    fuente_id: fuente.id,
    url: d.url || null,
    fecha_fuente: fechaFuente,
    vence_el: venceEl,
    estado: "aprobado",
    creado_por: "humano",
    verificado_por: d.verificado_por || null,
  };
  return { errores, registro, claveAprobado: `${registro.atributo_clave}|${claveEntidad(registro)}` };
}

// ---------- Validar una fila de tarjetas ----------
// hechosRef(ref) → { id } si es un hecho aprobado (en la base o aceptado en esta corrida), o { error }.
export function validarTarjeta(ctx, d, hechosRef) {
  const errores = [];
  const err = (columna, motivo) => errores.push({ columna, motivo });

  if (!d.ref_externa) err("ref_externa", "está vacío");
  else if (!REF.test(d.ref_externa)) err("ref_externa", "solo letras, números, guion, punto o guion bajo, sin espacios (máx. 60)");

  let familiaId = null;
  if (!d.familia) err("familia", "está vacío");
  else {
    const r = resolverFamilia(ctx, d.familia);
    if (r.error) err("familia", r.error); else familiaId = r.id;
  }

  let carreraId = null;
  if (d.carrera) {
    const r = resolverCarrera(ctx, d.carrera);
    if (r.error) err("carrera", r.error);
    else {
      carreraId = r.id;
      const c = ctx.carreraPorId.get(r.id);
      if (familiaId && c.familia_id !== familiaId) err("carrera", `«${c.nombre}» es de la familia ${c.familia_id ?? "(sin familia)"}, no de ${familiaId}`);
    }
  }

  const tipo = normalizar(d.tipo);
  if (!["duro", "engancha"].includes(tipo)) err("tipo", "debe ser duro o engancha");

  if (!d.titulo) err("titulo", "está vacío");
  else if (d.titulo.length > 80) err("titulo", `tiene ${d.titulo.length} caracteres (máx. 80)`);

  if (!d.texto) err("texto", "está vacío");
  else if (contarFrases(d.texto) > MAX_FRASES) err("texto", `tiene ${contarFrases(d.texto)} frases (máx. ${MAX_FRASES})`);

  const eje = normalizar(d.eje);
  if (eje && !EJES.includes(eje)) err("eje", `debe estar vacío o ser uno de: ${EJES.join(", ")}`);

  const refs = (d.hechos_refs || "").split("|").map((r) => r.trim()).filter(Boolean);
  const hechos = [];
  for (const ref of refs) {
    if (!d.ref_externa?.startsWith(PREFIJO_PRUEBA) && ref.startsWith(PREFIJO_PRUEBA)) {
      err("hechos_refs", `${ref} es un hecho de prueba; una tarjeta real no puede usarlo`);
      continue;
    }
    const r = hechosRef(ref);
    if (r.error) err("hechos_refs", r.error); else hechos.push(r.id);
  }
  if (new Set(refs).size !== refs.length) err("hechos_refs", "hay referencias repetidas");
  if (!refs.length && /\d/.test(`${d.titulo ?? ""} ${d.texto ?? ""}`)) {
    err("hechos_refs", "la tarjeta tiene una cifra: el hecho que la respalda debe ir en hechos_refs");
  }

  let orden = 0;
  if (d.orden) {
    if (!/^-?\d+$/.test(d.orden)) err("orden", "debe ser un número entero");
    else orden = Number(d.orden);
  }

  if (errores.length) return { errores };
  return {
    errores,
    registro: {
      ref_externa: d.ref_externa, familia_id: familiaId, carrera_id: carreraId, tipo, titulo: d.titulo, texto: d.texto,
      eje: eje || null, hechos, orden, activa: true,
    },
  };
}

// ---------- Tarjetas de grupo ----------
// Si la columna carrera es el nombre de un grupo, la tarjeta se copia a cada carrera activa del grupo,
// con la familia de esa carrera y ref_externa = {ref}-{carrera_id}. Así, carreras casi iguales de
// familias distintas (Agronomía e Ingeniería Agronómica) comparten tarjetas.
// Devuelve null si no es un grupo, { errores } si no se puede expandir, o { filas: [datos...] }.
const LARGO_ID = 37; // «-» + uuid
export function expandirTarjeta(ctx, d) {
  const grupo = d.carrera ? ctx.grupos?.get(normalizar(d.carrera)) : null;
  if (!grupo) return null;
  const errores = [];
  if (!d.ref_externa) errores.push({ columna: "ref_externa", motivo: "está vacío" });
  else if (d.ref_externa.length + LARGO_ID > 60) {
    errores.push({ columna: "ref_externa", motivo: `en una tarjeta de grupo la ref_externa puede tener hasta ${60 - LARGO_ID} caracteres, porque se le añade el id de cada carrera` });
  }
  if (!d.familia) errores.push({ columna: "familia", motivo: "está vacío" });
  else {
    const r = resolverFamilia(ctx, d.familia);
    if (r.error) errores.push({ columna: "familia", motivo: r.error });
  }
  const carreras = [];
  for (const id of grupo.carreraIds) {
    const c = ctx.carreraPorId.get(id);
    if (!c) errores.push({ columna: "carrera", motivo: `el grupo «${grupo.nombre}» tiene la carrera ${id}, que no está en el catálogo` });
    else if (c.activo !== false) carreras.push(c);
  }
  if (!errores.length && !carreras.length) errores.push({ columna: "carrera", motivo: `el grupo «${grupo.nombre}» no tiene carreras activas` });
  if (errores.length) return { errores };
  return {
    filas: carreras.map((c) => ({ ...d, ref_externa: `${d.ref_externa}-${c.id}`, familia: c.familia_id ?? "", carrera: c.id, nombreCarrera: c.nombre })),
  };
}

// ---------- Importar ----------
// hechos y tarjetas: arreglos de { linea, datos, sobrantes } (de leerCsv) o null para saltar ese archivo.
// Con dryRun (o sin db) solo valida.
export async function importar({ db, ctx, hechos = null, tarjetas = null, dryRun = false, nombreHechos = "hechos", nombreTarjetas = "tarjetas" }) {
  const resultados = [];
  const ahora = new Date().toISOString();
  const soloValidar = dryRun || !db;
  const rechazar = (archivo, f, ref, errores) => resultados.push({ archivo, fila: f.linea, ref, resultado: "rechazado", errores });

  // ---- Hechos ----
  const vistosRef = new Map();
  const rechazadosRef = new Set();
  const vistosClave = new Map();
  for (const f of hechos ?? []) {
    const d = f.datos;
    const v = validarHecho(ctx, d);
    if (f.sobrantes) v.errores.push({ columna: "(fila)", motivo: "tiene más columnas que la cabecera; revisa comas sin comillas" });
    if (d.ref_externa && vistosRef.has(d.ref_externa)) v.errores.push({ columna: "ref_externa", motivo: `repetido: ya está en la fila ${vistosRef.get(d.ref_externa)}` });
    if (d.ref_externa && !vistosRef.has(d.ref_externa)) vistosRef.set(d.ref_externa, f.linea);
    if (v.claveAprobado) {
      if (vistosClave.has(v.claveAprobado)) {
        v.errores.push({ columna: "entidad_ref", motivo: `la fila ${vistosClave.get(v.claveAprobado)} ya trae ${d.atributo_clave} para esta entidad` });
      } else {
        vistosClave.set(v.claveAprobado, f.linea);
        const otro = ctx.aprobados.get(v.claveAprobado);
        if (otro && otro !== d.ref_externa) {
          v.errores.push({ columna: "entidad_ref", motivo: `ya hay un hecho aprobado (${otro}) de ${d.atributo_clave} para esta entidad; para cambiarlo, usa su misma ref_externa` });
        }
      }
    }
    if (v.errores.length) { rechazadosRef.add(d.ref_externa); rechazar(nombreHechos, f, d.ref_externa, v.errores); continue; }

    const previo = ctx.hechosPorRef.get(d.ref_externa);
    let id = previo?.id ?? `(nuevo:${d.ref_externa})`;
    if (!soloValidar) {
      const { data, error } = await db.from("hecho").upsert({ ...v.registro, verificado_el: ahora }, { onConflict: "ref_externa" }).select("id").single();
      if (error) { rechazadosRef.add(d.ref_externa); rechazar(nombreHechos, f, d.ref_externa, [{ columna: "(base)", motivo: error.message }]); continue; }
      id = data.id;
    }
    // Lo aceptado queda disponible para las tarjetas de esta corrida.
    if (previo && ctx.aprobados.get(previo.clave) === d.ref_externa) ctx.aprobados.delete(previo.clave);
    ctx.hechosPorRef.set(d.ref_externa, { id, estado: "aprobado", clave: v.claveAprobado });
    ctx.aprobados.set(v.claveAprobado, d.ref_externa);
    resultados.push({ archivo: nombreHechos, fila: f.linea, ref: d.ref_externa, resultado: previo ? "actualizado" : "insertado", errores: [] });
  }

  // ---- Tarjetas ----
  const hechosRef = (ref) => {
    const h = ctx.hechosPorRef.get(ref);
    if (!h) return { error: rechazadosRef.has(ref) ? `el hecho ${ref} fue rechazado en esta carga` : `no existe el hecho ${ref}` };
    if (h.estado !== "aprobado") return { error: `el hecho ${ref} está ${h.estado}, no aprobado` };
    return { id: h.id };
  };
  const vistasT = new Map();
  const guardarTarjeta = async (f, ref, registro) => {
    const existia = ctx.tarjetasPorRef.has(ref);
    if (!soloValidar) {
      const { error } = await db.from("tarjeta_realidad").upsert(registro, { onConflict: "ref_externa" });
      if (error) { rechazar(nombreTarjetas, f, ref, [{ columna: "(base)", motivo: error.message }]); return; }
    }
    ctx.tarjetasPorRef.add(ref);
    resultados.push({ archivo: nombreTarjetas, fila: f.linea, ref, resultado: existia ? "actualizado" : "insertado", errores: [] });
  };
  for (const f of tarjetas ?? []) {
    const d = f.datos;

    // Tarjeta de grupo: todo o nada. Si una copia falla, no se guarda ninguna y se informa una sola vez.
    const expansion = expandirTarjeta(ctx, d);
    if (expansion) {
      const errores = [...(expansion.errores ?? [])];
      if (f.sobrantes) errores.push({ columna: "(fila)", motivo: "tiene más columnas que la cabecera; revisa comas sin comillas" });
      if (d.ref_externa && vistasT.has(d.ref_externa)) errores.push({ columna: "ref_externa", motivo: `repetido: ya está en la fila ${vistasT.get(d.ref_externa)}` });
      else if (d.ref_externa) vistasT.set(d.ref_externa, f.linea);
      const copias = [];
      for (const copia of expansion.filas ?? []) {
        const v = validarTarjeta(ctx, copia, hechosRef);
        if (vistasT.has(copia.ref_externa)) v.errores.push({ columna: "ref_externa", motivo: `${copia.ref_externa} repetido: ya está en la fila ${vistasT.get(copia.ref_externa)}` });
        else vistasT.set(copia.ref_externa, f.linea);
        v.errores.forEach((e) => errores.push(e.columna === "carrera" || e.columna === "familia" ? { ...e, motivo: `${copia.nombreCarrera}: ${e.motivo}` } : e));
        copias.push({ ref: copia.ref_externa, registro: v.registro });
      }
      const unicos = [...new Map(errores.map((e) => [`${e.columna}|${e.motivo}`, e])).values()];
      if (unicos.length) { rechazar(nombreTarjetas, f, d.ref_externa, unicos); continue; }
      for (const c of copias) await guardarTarjeta(f, c.ref, c.registro);
      continue;
    }

    const v = validarTarjeta(ctx, d, hechosRef);
    if (f.sobrantes) v.errores.push({ columna: "(fila)", motivo: "tiene más columnas que la cabecera; revisa comas sin comillas" });
    if (d.ref_externa && vistasT.has(d.ref_externa)) v.errores.push({ columna: "ref_externa", motivo: `repetido: ya está en la fila ${vistasT.get(d.ref_externa)}` });
    else if (d.ref_externa) vistasT.set(d.ref_externa, f.linea);
    if (v.errores.length) { rechazar(nombreTarjetas, f, d.ref_externa, v.errores); continue; }
    await guardarTarjeta(f, d.ref_externa, v.registro);
  }
  return resultados;
}

// ---------- Reporte ----------
export function imprimirResultados(resultados, { dryRun = false } = {}) {
  const filas = [];
  for (const r of resultados) {
    const resultado = dryRun && r.resultado !== "rechazado" ? `${r.resultado} (simulado)` : r.resultado;
    if (!r.errores.length) filas.push([r.archivo, String(r.fila), r.ref || "—", resultado, "", ""]);
    r.errores.forEach((e, i) => filas.push(i ? ["", "", "", "", e.columna, e.motivo] : [r.archivo, String(r.fila), r.ref || "—", resultado, e.columna, e.motivo]));
  }
  const cab = ["Archivo", "Fila", "ref_externa", "Resultado", "Columna", "Motivo"];
  const anchos = cab.map((c, j) => Math.max(c.length, ...filas.map((f) => f[j].length)));
  const linea = (f) => f.map((c, j) => (j === f.length - 1 ? c : c.padEnd(anchos[j]))).join("  ").trimEnd();
  if (filas.length) {
    console.log(linea(cab));
    console.log(anchos.map((a, j) => "─".repeat(j === anchos.length - 1 ? Math.min(a, 40) : a)).join("  "));
    filas.forEach((f) => console.log(linea(f)));
  }
  const cuenta = (archivo, res) => resultados.filter((r) => r.archivo === archivo && r.resultado === res).length;
  console.log("");
  for (const archivo of [...new Set(resultados.map((r) => r.archivo))]) {
    console.log(`${archivo}: ${cuenta(archivo, "insertado")} insertados · ${cuenta(archivo, "actualizado")} actualizados · ${cuenta(archivo, "rechazado")} rechazados`);
  }
  if (dryRun) console.log("(--dry-run: no se guardó nada)");
}
