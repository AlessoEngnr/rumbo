import type { Metadata } from "next";
import CatalogoPanel from "./CatalogoPanel";

export const metadata: Metadata = { title: "Catálogo · Panel del evaluador · Rumbo" };

export default function Catalogo() {
  // TODO(HU05): verificar la sesión del evaluador; sin sesión, redirigir al acceso del panel.
  return <CatalogoPanel />;
}
