import type { Metadata } from "next";
import GuiaParticipante from "./GuiaParticipante";

export const metadata: Metadata = { title: "Tu guía · Rumbo" };

export default function PaginaGuia() {
  return <GuiaParticipante />;
}
