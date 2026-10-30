import type { Metadata } from "next";
import MiniTest from "./MiniTest";

export const metadata: Metadata = { title: "Mini test · Rumbo" };

export default function PaginaMiniTest() {
  return <MiniTest />;
}
