import type { Metadata } from "next";
import FlujoParticipante from "./FlujoParticipante";

export const metadata: Metadata = { title: "Participar · Rumbo" };

export default function Participar() {
  return <FlujoParticipante />;
}
