import type { Metadata } from "next";
import Encuesta from "./Encuesta";

export const metadata: Metadata = { title: "Encuesta · Rumbo" };

export default function PaginaEncuesta() {
  return <Encuesta />;
}
