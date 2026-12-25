"use client";

import { useState } from "react";
import { CheckCircle2, FileText, LayoutGrid, Vote } from "lucide-react";
import { Avatar, cn } from "./ui";

export function HomeShowcase() {
  const [tab, setTab] = useState<"board" | "doc">("board");

  return (
    <div className="paper-sheet overflow-hidden rounded-2xl border border-line bg-surface-elevated">
      {/* Cabecera del escaparate */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg border border-line bg-surface-2 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab("board")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              tab === "board" ? "bg-surface-elevated text-fg shadow-2xs" : "text-muted hover:text-fg",
            )}
          >
            <LayoutGrid className="size-3.5 text-accent-warm" aria-hidden />
            Panel compartido
          </button>
          <button
            type="button"
            onClick={() => setTab("doc")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              tab === "doc" ? "bg-surface-elevated text-fg shadow-2xs" : "text-muted hover:text-fg",
            )}
          >
            <FileText className="size-3.5 text-brand" aria-hidden />
            Documento
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span className="size-2 rounded-full bg-success" aria-hidden />3 activos
          </span>
          <div className="flex -space-x-1">
            <Avatar name="Laura Méndez" color="#1b4d89" size="xs" />
            <Avatar name="Carlos Ruiz" color="#c2451f" size="xs" />
            <Avatar name="Sofía Vega" color="#0f766e" size="xs" />
          </div>
        </div>
      </div>

      {tab === "board" ? (
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-accent-warm uppercase">
                Panel ejecutivo · Comité Mensual
              </p>
              <h2 className="mt-0.5 font-serif text-xl font-bold tracking-tight">
                Planeación y Cierre Q1
              </h2>
            </div>
            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">
              Laura editando
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-line bg-surface p-3">
              <p className="text-xs text-muted">Cumplimiento</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">88%</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full w-[88%] rounded-full bg-success" />
              </div>
            </div>
            <div className="rounded-xl border border-brand/50 bg-surface p-3">
              <p className="text-xs text-muted">Presupuesto</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">$54k / $60k</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full w-[90%] rounded-full bg-brand" />
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3">
              <p className="text-xs text-muted">Acuerdos</p>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums">6 de 7</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full w-[85%] rounded-full bg-warning" />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold">Seguimiento de actividades</span>
              <span className="text-muted">Responsable · Etapa</span>
            </div>
            <div className="divide-y divide-line text-xs">
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden />
                  Consolidar reporte financiero mensual
                </span>
                <span className="shrink-0 rounded bg-surface-2 px-2 py-0.5 text-muted">
                  Finanzas · Listo
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="font-medium">Validar contratos con nuevos proveedores</span>
                <span className="shrink-0 rounded bg-brand-soft px-2 py-0.5 font-medium text-brand">
                  Legal · En revisión
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium">
              <Vote className="size-3.5 shrink-0 text-accent-warm" aria-hidden />
              ¿Aprobamos el calendario de entregas del próximo trimestre?
            </span>
            <span className="shrink-0 font-mono font-semibold text-success tabular-nums">
              5 a favor
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-5 p-6 font-serif">
          <div className="border-b border-line pb-3 font-sans">
            <p className="text-[11px] font-semibold tracking-wider text-brand uppercase">
              Documento colaborativo
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-bold tracking-tight">
              Minuta del Comité Directivo
            </h2>
          </div>
          <p className="pt-1 text-sm leading-8 text-fg">
            Se revisaron los resultados del cierre trimestral con todas las direcciones. La meta
            comercial superó la proyección inicial
            <span className="relative mx-0.5 inline-block h-4 border-l-2 border-[#1b4d89] align-middle">
              <span className="absolute -top-4 left-[-2px] rounded rounded-bl-none bg-[#1b4d89] px-1.5 py-px font-sans text-[10px] leading-tight font-semibold whitespace-nowrap text-white">
                Laura
              </span>
            </span>{" "}
            y se acordó adelantar la planeación anual.
          </p>
          <p className="text-sm leading-8 text-fg">
            <span className="rounded-xs bg-[#c2451f]/15 px-0.5">
              Compromiso prioritario: publicar los lineamientos de operación
            </span>
            <span className="relative mx-0.5 inline-block h-4 border-l-2 border-[#c2451f] align-middle">
              <span className="absolute -top-4 left-[-2px] rounded rounded-bl-none bg-[#c2451f] px-1.5 py-px font-sans text-[10px] leading-tight font-semibold whitespace-nowrap text-white">
                Carlos
              </span>
            </span>{" "}
            antes del viernes a las 14:00 h.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Finanzas compartirá el anexo presupuestal actualizado en el panel del área.</li>
            <li>Personas coordinará el calendario de incorporación del nuevo equipo.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
