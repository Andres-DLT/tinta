"use client";

import { useRef, useState, useTransition } from "react";
import { FilePlus2, FileText, Folder, LayoutGrid, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { Button, cn } from "@/components/ui";
import type { DocumentKind } from "@/lib/collab/protocol";
import { WORKSPACE_TEMPLATES, type WorkspaceTemplate } from "@/lib/collab/templates";
import {
  createFromCustomTemplateAction,
  createWorkspaceItem,
  deleteCustomTemplateAction,
} from "./actions";

export interface CustomTemplateSummary {
  id: string;
  name: string;
  subtitle: string;
  kind: DocumentKind;
  area: string;
  isShared: boolean;
  isMine: boolean;
}

const SUGGESTED_AREAS = ["Dirección", "Finanzas", "Operaciones", "Comercial", "Personas", "Legal"];

export function CreateResourceActions({
  customTemplates = [],
}: {
  customTemplates?: CustomTemplateSummary[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<DocumentKind>("board");
  const [selectedId, setSelectedId] = useState<string>("project-board");
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [customArea, setCustomArea] = useState("");
  const [pending, startTransition] = useTransition();

  const openTemplates = (initialKind: DocumentKind) => {
    setTab(initialKind);
    setSelectedCustomId(null);
    const first = WORKSPACE_TEMPLATES.find((t) => t.kind === initialKind);
    if (first) {
      setSelectedId(first.id);
      setCustomTitle(first.defaultTitle);
    }
    setCustomArea("");
    dialogRef.current?.showModal();
  };

  const selectTemplate = (tpl: WorkspaceTemplate) => {
    setSelectedCustomId(null);
    setSelectedId(tpl.id);
    setCustomTitle(tpl.defaultTitle);
  };

  const selectCustomTemplate = (tpl: CustomTemplateSummary) => {
    setSelectedCustomId(tpl.id);
    setCustomTitle(tpl.name);
    setCustomArea(tpl.area);
  };

  const visibleTemplates = WORKSPACE_TEMPLATES.filter((t) => t.kind === tab);
  const visibleCustom = customTemplates.filter((t) => t.kind === tab);
  const activeTemplate =
    WORKSPACE_TEMPLATES.find((t) => t.id === selectedId) ?? visibleTemplates[0];

  const handleQuickDoc = () => {
    startTransition(async () => {
      await createWorkspaceItem("document", "blank-doc", "", "");
    });
  };

  const handleCreateFromDialog = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      if (selectedCustomId) {
        await createFromCustomTemplateAction(
          selectedCustomId,
          customTitle.trim(),
          customArea.trim(),
        );
        return;
      }
      if (!activeTemplate) return;
      await createWorkspaceItem(
        activeTemplate.kind,
        activeTemplate.id,
        customTitle.trim() || activeTemplate.defaultTitle,
        customArea.trim(),
      );
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          id="btn-new-board"
          type="button"
          onClick={() => openTemplates("board")}
          disabled={pending}
        >
          <LayoutGrid className="size-4" aria-hidden />
          Nuevo panel
        </Button>
        <Button
          id="btn-new-doc"
          type="button"
          variant="secondary"
          onClick={handleQuickDoc}
          disabled={pending}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <FilePlus2 className="size-4 text-brand" aria-hidden />
          )}
          Nuevo documento
        </Button>
        <Button
          id="btn-open-templates"
          type="button"
          variant="ghost"
          onClick={() => openTemplates("document")}
          disabled={pending}
          className="text-xs"
        >
          <Sparkles className="size-3.5 text-accent-warm" aria-hidden />
          Plantillas
        </Button>
      </div>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(40rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-serif text-lg font-bold">Crear nuevo espacio de trabajo</h2>
            <p className="text-xs text-muted">
              Elige una plantilla corporativa, usa una personalizada o empieza en blanco.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Cerrar</span>
          </button>
        </div>

        <form onSubmit={handleCreateFromDialog} className="max-h-[82dvh] space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-2 rounded-lg border border-line bg-surface-2 p-1 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setTab("board");
                const first = WORKSPACE_TEMPLATES.find((t) => t.kind === "board");
                if (first) selectTemplate(first);
              }}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-md py-1.5 transition-colors cursor-pointer",
                tab === "board"
                  ? "bg-surface-elevated text-fg shadow-2xs"
                  : "text-muted hover:text-fg",
              )}
            >
              <LayoutGrid className="size-4 text-accent-warm" aria-hidden />
              Panel compartido
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("document");
                const first = WORKSPACE_TEMPLATES.find((t) => t.kind === "document");
                if (first) selectTemplate(first);
              }}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-md py-1.5 transition-colors cursor-pointer",
                tab === "document"
                  ? "bg-surface-elevated text-fg shadow-2xs"
                  : "text-muted hover:text-fg",
              )}
            >
              <FileText className="size-4 text-brand" aria-hidden />
              Documento editorial
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {visibleTemplates.map((tpl) => {
              const selected = !selectedCustomId && activeTemplate?.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => selectTemplate(tpl)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border p-3.5 text-left transition-all cursor-pointer",
                    selected
                      ? "border-brand bg-brand-soft/45 ring-1 ring-brand"
                      : "border-line bg-surface hover:border-line-strong",
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{tpl.name}</span>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted uppercase">
                      {tpl.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{tpl.subtitle}</p>
                </button>
              );
            })}
          </div>

          {visibleCustom.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                Plantillas guardadas de tu equipo
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {visibleCustom.map((tpl) => {
                  const selected = selectedCustomId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={cn(
                        "relative flex flex-col rounded-xl border p-3.5 transition-all",
                        selected
                          ? "border-brand bg-brand-soft/45 ring-1 ring-brand"
                          : "border-line bg-surface hover:border-line-strong",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => selectCustomTemplate(tpl)}
                        className="flex flex-1 flex-col items-start text-left cursor-pointer"
                      >
                        <span className="pr-6 text-sm font-semibold">{tpl.name}</span>
                        <span className="mt-0.5 text-[10px] font-medium text-brand">
                          {tpl.isShared ? "Compartida" : "Personal"}
                          {tpl.area ? ` · ${tpl.area}` : ""}
                        </span>
                        {tpl.subtitle && (
                          <p className="mt-1 text-xs leading-relaxed text-muted">{tpl.subtitle}</p>
                        )}
                      </button>
                      {tpl.isMine && (
                        <button
                          type="button"
                          title="Eliminar plantilla"
                          onClick={() =>
                            startTransition(async () => {
                              await deleteCustomTemplateAction(tpl.id);
                              if (selectedCustomId === tpl.id) setSelectedCustomId(null);
                            })
                          }
                          className="absolute top-2.5 right-2.5 grid size-6 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold tracking-wide text-muted uppercase">
                Título inicial (opcional)
              </span>
              <input
                type="text"
                maxLength={200}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={
                  tab === "board"
                    ? "Ej. Seguimiento Trimestral"
                    : "Ej. Minuta Comité Mensual"
                }
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-fg placeholder:text-muted/60 focus:border-brand focus:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1 text-xs font-semibold tracking-wide text-muted uppercase">
                <Folder className="size-3" aria-hidden />
                Área / carpeta (opcional)
              </span>
              <input
                type="text"
                list="tinta-area-suggestions"
                maxLength={40}
                value={customArea}
                onChange={(e) => setCustomArea(e.target.value)}
                placeholder="Ej. Finanzas, Dirección…"
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-fg placeholder:text-muted/60 focus:border-brand focus:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <datalist id="tinta-area-suggestions">
                {SUGGESTED_AREAS.map((area) => (
                  <option key={area} value={area} />
                ))}
              </datalist>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => dialogRef.current?.close()}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {tab === "board" ? "Crear panel" : "Crear documento"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
