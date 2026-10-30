// Tipos y agrupación del catálogo (v_catalogo) para las listas encadenadas
// universidad → carrera → sede. Sin dependencias de servidor: el cliente
// importa los tipos.

export const DEPARTAMENTO_POR_DEFECTO = "LA LIBERTAD";

/**
 * Ponte en Carrera (MINEDU): ingresos y demanda por carrera. Es un enlace general,
 * no hay páginas por familia; por eso no se usa familia_carrera.enlace_ponte.
 * Se reutiliza en el panel (HU03) y en la pantalla de perfil (HU08).
 */
export const PONTE_EN_CARRERA_URL = "https://ponteencarrera.minedu.gob.pe/pec-portal-web/inicio/donde-estudiar";
export const PONTE_EN_CARRERA_TEXTO = "Ingresos y demanda por carrera: Ponte en Carrera (MINEDU)";

/** Columnas de v_catalogo que usa el registro. */
export type FilaCatalogo = {
  oferta_id: string;
  carrera_id: string;
  carrera: string;
  denominacion: string;
  institucion_codigo: string;
  institucion: string;
  siglas: string | null;
  gestion: "publica" | "privada";
  modalidad: string | null;
  horario: "regular" | "diferenciado";
  provincia: string | null;
  distrito: string | null;
};

export type Sede = { ofertaId: string; nombre: string };
export type CarreraCatalogo = { id: string; nombre: string; sedes: Sede[] };
export type Universidad = {
  codigo: string;
  nombre: string;
  siglas: string | null;
  gestion: "publica" | "privada";
  carreras: CarreraCatalogo[];
};
export type Catalogo = {
  departamento: string;
  departamentos: string[];
  universidades: Universidad[];
};

const MINUSCULAS = new Set(["de", "del", "la", "las", "los", "y", "e"]);

/** "SÁNCHEZ CARRIÓN" → "Sánchez Carrión". */
export function nombrePropio(texto: string) {
  return texto
    .toLocaleLowerCase("es")
    .split(" ")
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase("es") + p.slice(1)))
    .join(" ");
}

function nombreSede(f: FilaCatalogo, conDenominacion: boolean) {
  const lugar = [f.distrito, f.provincia && f.provincia !== f.distrito ? f.provincia : null]
    .filter((x): x is string => !!x)
    .map(nombrePropio);
  let nombre = lugar.length ? `${lugar[0]}${lugar[1] ? ` (${lugar[1]})` : ""}` : "Sede principal";
  if (conDenominacion) nombre = `${f.denominacion} · ${nombre}`;
  if (f.horario === "diferenciado") nombre += " · horario diferenciado";
  if (f.modalidad && f.modalidad !== "presencial") nombre += ` · ${f.modalidad}`;
  return nombre;
}

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");

/**
 * Agrupa las ofertas de un departamento. Las ofertas que se ven iguales para
 * el participante (mismo lugar, horario y modalidad; v_catalogo no expone
 * codigo_local) se juntan en una sola sede.
 */
export function agruparCatalogo(filas: FilaCatalogo[]): Universidad[] {
  const unis = new Map<string, { u: Universidad; carreras: Map<string, FilaCatalogo[]> }>();
  for (const f of filas) {
    let entrada = unis.get(f.institucion_codigo);
    if (!entrada) {
      entrada = {
        u: { codigo: f.institucion_codigo, nombre: f.institucion, siglas: f.siglas, gestion: f.gestion, carreras: [] },
        carreras: new Map(),
      };
      unis.set(f.institucion_codigo, entrada);
    }
    const lista = entrada.carreras.get(f.carrera_id) ?? [];
    lista.push(f);
    entrada.carreras.set(f.carrera_id, lista);
  }

  return [...unis.values()]
    .map(({ u, carreras }) => {
      u.carreras = [...carreras.values()]
        .map((ofertas) => {
          const conDenominacion = new Set(ofertas.map((o) => o.denominacion)).size > 1;
          const sedes = new Map<string, Sede>();
          for (const o of [...ofertas].sort((a, b) => a.oferta_id.localeCompare(b.oferta_id))) {
            const nombre = nombreSede(o, conDenominacion);
            if (!sedes.has(nombre)) sedes.set(nombre, { ofertaId: o.oferta_id, nombre });
          }
          return { id: ofertas[0].carrera_id, nombre: ofertas[0].carrera, sedes: [...sedes.values()].sort(porNombre) };
        })
        .sort(porNombre);
      return u;
    })
    .sort(porNombre);
}
