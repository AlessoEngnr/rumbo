// Genera data/borradores/hechos-fase4-claude.csv: datos para la fase 4 (balanza) buscados por
// Claude en fuentes oficiales el 12-11-2026, para PROBAR la funcionalidad del MVP. Todo va
// firmado «Claude (por revisar)»: el equipo debe revisarlo en su fuente antes del piloto.
//
// Fuentes:
//   - ingreso_egresados: Ponte en Carrera (MINEDU–PRONABEC / MTPE), «Remuneración promedio mensual,
//     mínima y máxima de jóvenes profesionales universitarios, según familia de carreras, 2020»
//     (egresados 2017–2019; mín. y máx. = percentiles 10 y 90).
//   - pension_ciclo: UTP, «Guía del Estudiante Pregrado Trujillo – Agosto 2026» (DPA-GU0754).
//   - modalidades_admision: UNT, Reglamento de Admisión (R. C. U. N.º 0299-2018/UNT, mod. 070-2019).
//
// Uso:
//   node scripts/datos-fase4-claude.mjs
//   node --env-file=.env.local scripts/cargar-hechos.mjs --hechos data/borradores/hechos-fase4-claude.csv --tarjetas data/plantillas/tarjetas.csv --dry-run
import { writeFileSync } from "node:fs";

const POR = "Claude (por revisar)";
const PEC = "https://ponteencarrera.minedu.gob.pe/pec-portal-web/assets/archivos/cuanto-ganan-profesionales-universitarios.pdf";
const UTP = "https://www.utp.edu.pe/sites/default/files/2026-08/DPA-GU0754-Guia-del-Estudiante-Trujillo-Pregrado-Agosto-2026.pdf";
const UNT = "https://transparencia.unitru.edu.pe/TransparenciaAcademica/assets/pdf/ReglamentoAdmisionUNT.pdf";

// Familia de Ponte en Carrera: [nombre, promedio, mín., máx., carreras del catálogo que la representan].
const INGRESOS = [
  ["Medicina", 3107, 930, 6100, ["Medicina", "Medicina Humana"]],
  ["Estadística", 3403, 1400, 6000, ["Estadística"]],
  ["Ingeniería de Sistemas y Cómputo", 2876, 1200, 5000, ["Ingeniería de Sistemas", "Ingeniería de Sistemas e Informática", "Ingeniería de Computación y Sistemas", "Ingeniería de Sistemas Computacionales", "Ingeniería Informática", "Ingeniería de Software"]],
  ["Economía", 2690, 1100, 5000, ["Economía", "Economía y Finanzas"]],
  ["Ingeniería Industrial", 2586, 1200, 4500, ["Ingeniería Industrial"]],
  ["Ingeniería Mecánica", 2485, 1100, 4300, ["Ingeniería Mecánica"]],
  ["Ingeniería Minera, Metalurgia y Petróleo", 2406, 1200, 4000, ["Ingeniería de Minas", "Ingeniería Metalúrgica"]],
  ["Ingeniería Electrónica", 2327, 1200, 3900, ["Ingeniería Electrónica"]],
  ["Administración de Empresas", 2272, 1000, 4100, ["Administración", "Administración de Empresas", "Administración de Negocios"]],
  ["Ingeniería Civil", 2270, 930, 3700, ["Ingeniería Civil"]],
  ["Derecho", 2111, 930, 3800, ["Derecho"]],
  ["Negocios Internacionales", 2069, 1000, 3500, ["Administración y Negocios Internacionales", "Administración de Negocios Internacionales"]],
  ["Ciencias de la Comunicación", 2048, 1000, 3500, ["Ciencias de la Comunicación"]],
  ["Antropología y Arqueología", 2033, 1000, 3500, ["Antropología", "Arqueología"]],
  ["Enfermería", 1956, 1100, 3000, ["Enfermería"]],
  ["Arquitectura y Urbanismo", 1897, 930, 3200, ["Arquitectura", "Arquitectura y Urbanismo"]],
  ["Farmacia y Bioquímica", 1872, 1100, 3000, ["Farmacia y Bioquímica"]],
  ["Psicología", 1871, 930, 3100, ["Psicología"]],
  ["Educación Especial", 1868, 930, 3000, ["Educación Especial"]],
  ["Trabajo Social", 1848, 1100, 2800, ["Trabajo Social"]],
  ["Contabilidad y Finanzas", 1807, 1000, 2800, ["Contabilidad", "Contabilidad y Finanzas", "Contabilidad Financiera"]],
  ["Educación Física", 1789, 1000, 2600, ["Educación Física, Recreación y Deportes"]],
  ["Obstetricia", 1741, 1000, 2800, ["Obstetricia"]],
  ["Ingeniería en Industrias Alimentarias", 1708, 1100, 2400, ["Ingeniería en Industrias Alimentarias"]],
  ["Educación Inicial", 1690, 930, 3100, ["Educación Inicial"]],
  ["Ingeniería en Agroindustria", 1656, 1100, 2300, ["Ingeniería Agroindustrial"]],
  ["Nutrición", 1641, 930, 2400, ["Nutrición"]],
  ["Biología", 1604, 1000, 2200, ["Ciencias Biológicas"]],
  ["Veterinaria", 1575, 930, 2500, ["Medicina Veterinaria y Zootecnia"]],
  [
    "Administración de Servicios Turísticos, Hotelería y Gastronomía",
    1535,
    930,
    2300,
    ["Turismo", "Administración en Turismo y Hotelería", "Gestión Turística, Hotelería y Gastronomía", "Administración Turística", "Administración y Servicios Turísticos"],
  ],
  ["Educación Primaria", 1531, 930, 2200, ["Educación Primaria"]],
  ["Ciencias Políticas", 1341, 1000, 1700, ["Ciencia Política y Gobernabilidad"]],
  ["Odontología", 1151, 930, 1800, ["Estomatología"]],
];

// UTP Trujillo, Agosto 2026: cuota con carga completa (12–22 horas) × 5 cuotas por ciclo.
// Psicología (facultad propia) queda fuera: la guía no dice en qué grupo está.
const UTP_GRUPO = {
  ing: { cuota: 640, nombre: "Carreras de Ciencias de la salud, Ingeniería y Arquitectura" },
  ges: { cuota: 610, nombre: "Carreras de Gestión y Humanidades" },
};
const UTP_OFERTAS = [
  ["Arquitectura", "ing"],
  ["Ingeniería Civil", "ing"],
  ["Ingeniería Industrial", "ing"],
  ["Ingeniería de Sistemas e Informática", "ing"],
  ["Administración de Empresas", "ges"],
  ["Administración de Negocios Internacionales", "ges"],
  ["Administración y Marketing", "ges"],
  ["Contabilidad", "ges"],
  ["Derecho", "ges"],
];

const UNT_OFERTAS = [
  "Arquitectura y Urbanismo | UNT | LA LIBERTAD | SL01",
  "Ingeniería Civil | UNT | LA LIBERTAD | SL01",
  "Ingeniería Industrial | UNT | LA LIBERTAD | F01L01",
  "Ingeniería Industrial | UNT | LA LIBERTAD | SL01",
  "Ingeniería Mecatrónica | UNT | LA LIBERTAD | SL01",
  "Ingeniería Mecánica | UNT | LA LIBERTAD | F01L01",
  "Ingeniería Mecánica | UNT | LA LIBERTAD | SL01",
  "Ingeniería Química | UNT | LA LIBERTAD | SL01",
  "Ingeniería de Minas | UNT | LA LIBERTAD | F02L01",
  "Ingeniería de Minas | UNT | LA LIBERTAD | SL01",
  "Ingeniería de Sistemas | UNT | LA LIBERTAD | F01L01",
  "Ingeniería de Sistemas | UNT | LA LIBERTAD | SL01",
  "Trabajo Social | UNT | LA LIBERTAD | F01L01",
  "Trabajo Social | UNT | LA LIBERTAD | SL01",
];
const UNT_TEXTO = "Examen ordinario, CEPUNT (centro preuniversitario) o extraordinario: primeros puestos, COAR, deportistas, personas con discapacidad y víctimas de la violencia";
const UNT_CITA =
  "Art. 2º El proceso de admisión a la Universidad Nacional de Trujillo (UNT), comprende las siguientes modalidades: Ordinario, Centro Pre Universitario de la UNT (CEPUNT), Extraordinario que a su vez comprende: Premios de Excelencia, Personas con Discapacidad, Deportistas Calificados de Alto Nivel, Beneficiarios de Víctimas de la Violencia, Egresados del Colegio de Alto Rendimiento (COAR), Traslados Internos, Traslados Externos, Segunda Profesión, Segunda Especialidad, Educación a Distancia y Escuela de Posgrado.";

const filas = [];
let n = 0;
const ref = (p) => `${p}${String(++n).padStart(3, "0")}`;

for (const [familia, prom, min, max, carreras] of INGRESOS) {
  for (const c of carreras) {
    filas.push({
      ref_externa: ref("CL-I"),
      atributo_clave: "ingreso_egresados",
      entidad_tipo: "carrera",
      entidad_ref: c,
      valor: JSON.stringify({ min, max }),
      texto_corto: `S/ ${min} – ${max} al mes · promedio S/ ${prom} (egresados 2017–2019)`,
      cita: `${familia} S/${prom.toLocaleString("en-US")} De S/${min} a S/${max}`,
      fuente_clave: "ponte_en_carrera",
      url: PEC,
      fecha_fuente: "2020-12-31",
    });
  }
}
n = 0;
for (const [carrera, g] of UTP_OFERTAS) {
  const { cuota, nombre } = UTP_GRUPO[g];
  const ciclo = cuota * 5;
  filas.push({
    ref_externa: ref("CL-P"),
    atributo_clave: "pension_ciclo",
    entidad_tipo: "oferta",
    entidad_ref: `${carrera} | UTP | LA LIBERTAD | F06L02`,
    valor: JSON.stringify({ min: ciclo, max: ciclo }),
    texto_corto: `S/ ${ciclo} por ciclo (5 cuotas de S/ ${cuota}, carga completa) + matrícula S/ 315`,
    cita: `${nombre} · Rango de horas 12 – 22 · S/ ${cuota}.00 · 5ta cuota 12 de diciembre del 2026 · Matrícula regular: S/ 315.00`,
    fuente_clave: "web_universidad",
    url: UTP,
    fecha_fuente: "2026-08-01",
  });
}
n = 0;
for (const o of UNT_OFERTAS) {
  filas.push({
    ref_externa: ref("CL-M"),
    atributo_clave: "modalidades_admision",
    entidad_tipo: "oferta",
    entidad_ref: o,
    valor: JSON.stringify(UNT_TEXTO),
    texto_corto: UNT_TEXTO,
    cita: UNT_CITA,
    fuente_clave: "web_universidad",
    url: UNT,
    fecha_fuente: "2019-02-28",
  });
}

const COLS = ["ref_externa", "atributo_clave", "entidad_tipo", "entidad_ref", "valor", "texto_corto", "cita", "fuente_clave", "url", "fecha_fuente", "vence_el", "verificado_por"];
const celda = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const lineas = filas.map((f) => COLS.map((c) => celda(c === "verificado_por" ? POR : f[c])).join(","));
writeFileSync("data/borradores/hechos-fase4-claude.csv", [COLS.join(","), ...lineas].join("\n") + "\n");
console.log(`${filas.length} filas → data/borradores/hechos-fase4-claude.csv`);
