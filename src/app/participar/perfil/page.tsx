import { redirect } from "next/navigation";

// La pantalla del perfil se reemplazó por la guía (HU10, sección 1 de docs/guia-ia.md).
export default function PaginaPerfil() {
  redirect("/participar/guia");
}
