// Pestañas del panel: las usa la página (servidor, para leer ?pestana=) y PanelEvaluador (cliente).
export type Pestana = "avance" | "resultados" | "usabilidad" | "reporte";
export const PESTANAS: [Pestana, string][] = [
  ["avance", "Avance"],
  ["resultados", "Resultados vocacionales"],
  ["usabilidad", "Usabilidad (SUS)"],
  ["reporte", "Reporte estadístico"],
];
