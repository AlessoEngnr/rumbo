import type { Metadata } from "next";
import { exigirSesion } from "@/lib/panel-sesion";
import CatalogoPanel from "./CatalogoPanel";

export const metadata: Metadata = { title: "Catálogo · Panel del evaluador · Rumbo" };

export default async function Catalogo() {
  await exigirSesion("/panel/catalogo");
  return <CatalogoPanel />;
}
