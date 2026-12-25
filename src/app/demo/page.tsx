import type { Metadata } from "next";
import { DemoWorkspace } from "./demo-workspace";

export const metadata: Metadata = {
  title: "Demostración interactiva",
  description:
    "Prueba en tiempo real los paneles compartidos y documentos colaborativos de Tinta sin necesidad de registrarte.",
};

export default function DemoPage() {
  return <DemoWorkspace />;
}
