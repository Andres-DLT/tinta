"use client";

import { useRef, useState, useTransition } from "react";
import { FilePlus2, FileText, LayoutGrid, Loader2, Sparkles, X } from "lucide-react";
import { Button, cn } from "@/components/ui";
import type { DocumentKind } from "@/lib/collab/protocol";
import { WORKSPACE_TEMPLATES, type WorkspaceTemplate } from "@/lib/collab/templates";
import { createWorkspaceItem } from "./actions";

export function CreateResourceActions() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<DocumentKind>("board");
  const [selectedId, setSelectedId] = useState<string>("project-board");
  const [customTitle, setCustomTitle] = useState("");
  const [pending, startTransition] = useTransition();

  const openTemplates = (initialKind: DocumentKind) => {
    setTab(initialKind);
    const first = WORKSPACE_TEMPLATES.find((t) => t.kind === initialKind);
    if (first) {
      setSelectedId(first.id);
      setCustomTitle(first.defaultTitle);
    }
    dialogRef.current?.showModal();
  };

  const selectTemplate = (tpl: WorkspaceTemplate) => {
    setSelectedId(tpl.id);
    setCustomTitle(tpl.defaultTitle);
  };

  const visibleTemplates = WORKSPACE_TEMPLATES.filter((t) => t.kind === tab);
  const activeTemplate =
    WORKSPACE_TEMPLATES.find((t) => t.id === selectedId) ?? visibleTemplates[0];

  const handleQuickDoc = () => {
    startTransition(async () => {
      await createWorkspaceItem("document", "blank-doc", "");
    });
  };

  const handleCreateFromDialog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate) return;
    startTransition(async () => {
      await createWorkspaceItem(
        activeTemplate.kind,
        activeTemplate.id,
        customTitle.trim() || activeTemplate.defaultTitle,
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
        className="m-auto w-[min(38rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-serif text-lg font-bold">Crear nuevo espacio de trabajo</h2>
            <p className="text-xs text-muted">
              Elige una estructura corporativa lista para colaborar o empieza en blanco.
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

        <form onSubmit={handleCreateFromDialog} className="space-y-5 p-5">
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
              const selected = activeTemplate?.id === tpl.id;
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
                tab === "board" ? "Ej. Seguimiento Trimestral · Dirección" : "Ej. Minuta Comité Mensual"
              }
              className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-fg placeholder:text-muted/60 focus:border-brand focus:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </label>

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
