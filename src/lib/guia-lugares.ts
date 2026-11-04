// Lugares y lejanía de la guía (HU10, sección 2.3 de docs/guia-ia.md).
// Funciones puras: el trayecto lo lee trayecto() de guia-lugares-servidor.ts y aquí
// solo se traduce a frases. Sin imports a propósito: la usan la pantalla, la API
// y los tests de Node.

/** Trayecto estimado de la capital de una provincia a la capital de un departamento. */
export type Trayecto = {
  origen_provincia: string; // '1306'
  destino_departamento: string; // '13'
  km: number | null;
  horas: number | null;
  sin_ruta: boolean;
};

/** Frases de la tabla de la sección 2.3, de la más cercana a la más lejana. */
export const FRECUENCIA = {
  casa: "Podrías seguir viviendo en tu casa.",
  finesDeSemana: "Podrías volver casi todos los fines de semana.",
  dosTresSemanas: "Podrías visitarlos cada dos o tres semanas.",
  mensual: "Lo viable sería visitarlos más o menos una vez al mes.",
  feriados: "Lo realista sería verlos en feriados largos y al terminar cada ciclo.",
  sinRuta: "No hay carretera directa: el viaje es en avión o por río. Lo realista sería verlos en vacaciones.",
} as const;

/** Tramos de la regla: hasta cuántas horas (inclusive) vale cada frase. */
const TRAMOS: [number, string][] = [
  [1.5, FRECUENCIA.casa],
  [4, FRECUENCIA.finesDeSemana],
  [8, FRECUENCIA.dosTresSemanas],
  [14, FRECUENCIA.mensual],
];

/** Nota al pie obligatoria por la licencia ODbL de OpenStreetMap (sección 13). */
export const NOTA_OSM = "Estimado con datos de © colaboradores de OpenStreetMap";

/**
 * La provincia 01 de cada departamento es la de su capital (Trujillo = 1301 → 13),
 * así que ese par es la misma ciudad.
 */
export const mismaCiudad = (t: Pick<Trayecto, "origen_provincia" | "destino_departamento">) =>
  t.origen_provincia === `${t.destino_departamento}01`;

/** Frase de frecuencia de visitas según las horas por carretera (sección 2.3). */
export function frecuenciaVisitas(t: Trayecto): string {
  if (t.sin_ruta || t.horas == null) return FRECUENCIA.sinRuta;
  if (mismaCiudad(t)) return FRECUENCIA.casa;
  for (const [hasta, frase] of TRAMOS) if (t.horas <= hasta) return frase;
  return FRECUENCIA.feriados;
}

const decimal = (n: number) => String(n).replace(".", ",");

/**
 * Horas por carretera en texto: «≈ 11 h por carretera», «más de 14 h por carretera»,
 * «Sin carretera directa» o «En tu misma ciudad». La pantalla agrega «estimado» al lado.
 * Las horas que llegan ya están ajustadas (data/geo/README.md, «Ajuste de horas»).
 *
 * Redondea siempre hacia arriba para no prometer menos viaje del real y para que
 * el texto no contradiga la frase de frecuencia en los bordes (1,5 / 4 / 8 / 14 h):
 * menos de 1 h en múltiplos de 5 min, menos de 10 h en medias horas, de 10 a 14 h
 * en horas enteras y más de 14 h sin cifra.
 */
export function horasTexto(t: Trayecto): string {
  if (t.sin_ruta || t.horas == null) return "Sin carretera directa";
  if (mismaCiudad(t)) return "En tu misma ciudad";
  // Quita el ruido de coma flotante (4.0000001 h no debe volverse 4,5 h).
  const h = Math.round(t.horas * 1e6) / 1e6;
  // Pasado el último tramo la cifra exacta ya no orienta (y el ajuste es más incierto).
  if (h > 14) return "más de 14 h por carretera";
  const minutos = Math.max(5, Math.ceil((h * 60) / 5) * 5);
  if (minutos < 60) return `≈ ${minutos} min por carretera`;
  if (h < 10) return `≈ ${decimal(Math.ceil(h * 2) / 2)} h por carretera`;
  return `≈ ${Math.ceil(h)} h por carretera`;
}
