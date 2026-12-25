"use client";

import { cn } from "@/components/ui";
import type { ConnectionStatus } from "./use-collaboration";

export function ConnectionBadge({ status, synced }: { status: ConnectionStatus; synced: boolean }) {
  const state =
    status === "connected" && synced
      ? {
          label: "Sincronizado",
          dot: "bg-success",
          hint: "Conectado. Todos los cambios se sincronizan y guardan automáticamente.",
        }
      : status === "disconnected"
        ? {
            label: "Sin conexión",
            dot: "bg-danger",
            hint: "Respaldo local activo: tus cambios se enviarán en cuanto vuelva la red.",
          }
        : {
            label: "Conectando…",
            dot: "bg-warning animate-pulse",
            hint: "Estableciendo conexión en tiempo real con el servidor…",
          };

  return (
    <span
      role="status"
      title={state.hint}
      aria-label={state.label}
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-1 text-xs font-medium whitespace-nowrap text-muted sm:px-2.5"
    >
      <span className={cn("size-2 shrink-0 rounded-full", state.dot)} aria-hidden />
      <span className="hidden md:inline">{state.label}</span>
    </span>
  );
}
