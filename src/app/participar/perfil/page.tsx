import type { Metadata } from "next";
import PerfilParticipante from "./PerfilParticipante";

export const metadata: Metadata = { title: "Tu perfil · Rumbo" };

export default function PaginaPerfil() {
  return <PerfilParticipante />;
}
