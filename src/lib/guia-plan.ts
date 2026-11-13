// Fase 5 · Tu plan: los próximos pasos del alumno, armados con su primera opción, la universidad
// que eligió, sus datos verificados, sus presiones y la distancia. Funciones puras: el servidor
// pasa lo que ya sabe; aquí solo se redacta. No se afirma nada que no venga de un hecho o de una
// regla general (la gratuidad de las universidades públicas es ley). Imports relativos con .ts.

export const PRONABEC = "https://www.pronabec.gob.pe";

/** Una universidad donde se ofrece la carrera, en uno de sus lugares. */
export type OfertaPlan = {
  oferta_id: string;
  universidad: string;
  siglas: string | null;
  gestion: "publica" | "privada";
  departamento: string;
  /** Enlace oficial de la carrera o, si no hay, la web de la universidad. */
  enlace: string | null;
  modalidad: string | null;
  /** Textos de hechos vigentes (null = sin dato verificado). */
  duracion: string | null;
  pension: string | null;
  admision: string | null;
};

export type PasoPlan = { id: string; texto: string; url: string | null };

export const nombreUniversidad = (o: Pick<OfertaPlan, "universidad" | "siglas">) => (o.siglas ? `${o.universidad} (${o.siglas})` : o.universidad);

/** Hasta 6 pasos concretos, en el orden en que conviene darlos. */
export function pasosDelPlan(a: {
  carrera: string | null;
  oferta: OfertaPlan | null;
  planB: { carrera: string; oferta: OfertaPlan | null } | null;
  presiones: readonly string[];
  /** Frecuencia de visitas si la universidad queda lejos (más de 4 h o sin carretera). */
  lejos: string | null;
}): PasoPlan[] {
  const p: PasoPlan[] = [];
  const { carrera, oferta } = a;
  if (!carrera) {
    p.push({ id: "elegir", texto: "Vuelve a la balanza y elige tu primera opción: con ella armamos tus pasos.", url: null });
  } else if (!oferta) {
    p.push({ id: "universidad", texto: `Elige en qué universidad postularías a ${carrera}.`, url: null });
  } else {
    const u = nombreUniversidad(oferta);
    const formas = oferta.admision
      ? ` Formas de ingresar: ${oferta.admision}.`
      : " Pregunta qué formas de ingreso tiene: examen, centro preuniversitario o primeros puestos.";
    p.push({ id: "admision", texto: `Revisa en la web de ${u} las fechas y requisitos de admisión de ${carrera}.${formas}`, url: oferta.enlace });
    if (oferta.gestion === "publica") {
      p.push({
        id: "costo",
        texto: "Es una universidad pública: la enseñanza es gratuita por ley, pero hay pagos de admisión y de matrícula. Confírmalos en su web.",
        url: oferta.enlace,
      });
    } else {
      p.push({
        id: "costo",
        texto: oferta.pension
          ? `La pensión es ${oferta.pension}. Conversa con tu familia si pueden asumirla.`
          : "Pide su escala de pensiones: en muchas privadas el monto cambia según la carrera o una categoría.",
        url: oferta.enlace,
      });
    }
  }
  const dinero = a.presiones.includes("dinero");
  p.push({
    id: "financiamiento",
    texto: `${dinero ? "Como te preocupa el dinero, revisa" : "Revisa"} las becas y créditos del Estado en PRONABEC (por ejemplo, Beca 18): los requisitos y las fechas cambian cada año.`,
    url: PRONABEC,
  });
  if (a.lejos) p.push({ id: "mudanza", texto: `Si te mudas, calcula vivienda, comida y pasajes. ${a.lejos}`, url: null });
  if (a.presiones.includes("familia")) {
    p.push({ id: "familia", texto: "Conversa con tu familia lo que descubriste en la guía y por qué elegiste esta carrera.", url: null });
  }
  if (a.planB) {
    const en = a.planB.oferta ? ` en ${nombreUniversidad(a.planB.oferta)}` : "";
    p.push({ id: "plan_b", texto: `Tu plan B es ${a.planB.carrera}${en}: revisa también su admisión, por si no se da la primera.`, url: a.planB.oferta?.enlace ?? null });
  }
  return p.slice(0, 6);
}
