"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FilePlus2,
  FileText,
  Folder,
  Home,
  LayoutGrid,
  Moon,
  Search,
  Star,
  X,
} from "lucide-react";
import { cn } from "@/components/ui";
import { createWorkspaceItem } from "@/app/docs/actions";
import type { DocumentKind } from "@/lib/collab/protocol";

export interface CommandPaletteDoc {
  id: string;
  title: string;
  kind: DocumentKind;
  area?: string;
  isFavorite?: boolean;
}

export function CommandPalette({
  documents = [],
  onSelectArea,
}: {
  documents?: CommandPaletteDoc[];
  onSelectArea?: (area: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialogRef.current?.open) {
          dialogRef.current.close();
        } else {
          setQuery("");
          dialogRef.current?.showModal();
          setTimeout(() => inputRef.current?.focus(), 0);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const close = () => dialogRef.current?.close();

  const q = query.trim().toLowerCase();

  const matchingDocs = useMemo(() => {
    return documents
      .filter((d) => {
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          (d.area ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [documents, q]);

  const areas = useMemo(() => {
    const set = new Set<string>();
    for (const d of documents) {
      if (d.area?.trim()) set.add(d.area.trim());
    }
    return [...set]
      .filter((a) => !q || a.toLowerCase().includes(q))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 6);
  }, [documents, q]);

  const toggleTheme = () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("tinta-theme", next);
    } catch {
      // ignore storage errors
    }
    close();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQuery("");
          dialogRef.current?.showModal();
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        title="Búsqueda y acciones rápidas (Ctrl+K)"
        className="no-print hidden items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted hover:border-line-strong hover:text-fg md:inline-flex cursor-pointer"
      >
        <Search className="size-3.5" aria-hidden />
        <span>Buscar…</span>
        <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[10px]">
          ⌘K
        </kbd>
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto mt-[14vh] w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar archivos, áreas o ejecutar una acción…"
            className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={close}
            className="grid size-7 place-items-center rounded text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Cerrar</span>
          </button>
        </div>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto p-3 text-sm">
          {/* Acciones rápidas */}
          <div className="space-y-1">
            <p className="px-2 text-[10px] font-semibold tracking-wider text-muted uppercase">
              Acciones rápidas
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                close();
                startTransition(async () => {
                  await createWorkspaceItem("board", "project-board", "Seguimiento de proyecto");
                });
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-surface-2 cursor-pointer"
            >
              <LayoutGrid className="size-4 text-accent-warm" aria-hidden />
              Crear nuevo panel de seguimiento
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                close();
                startTransition(async () => {
                  await createWorkspaceItem("document", "blank-doc", "");
                });
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-surface-2 cursor-pointer"
            >
              <FilePlus2 className="size-4 text-brand" aria-hidden />
              Crear nuevo documento editorial
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                router.push("/docs");
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-surface-2 cursor-pointer"
            >
              <Home className="size-4 text-muted" aria-hidden />
              Ir a mi espacio de trabajo
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-surface-2 cursor-pointer"
            >
              <Moon className="size-4 text-muted" aria-hidden />
              Alternar tema claro / oscuro
            </button>
          </div>

          {/* Áreas */}
          {areas.length > 0 && onSelectArea && (
            <div className="space-y-1">
              <p className="px-2 text-[10px] font-semibold tracking-wider text-muted uppercase">
                Filtrar por área / carpeta
              </p>
              {areas.map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => {
                    onSelectArea(area);
                    close();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-surface-2 cursor-pointer"
                >
                  <Folder className="size-4 text-brand" aria-hidden />
                  {area}
                </button>
              ))}
            </div>
          )}

          {/* Archivos */}
          {matchingDocs.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[10px] font-semibold tracking-wider text-muted uppercase">
                Documentos y paneles
              </p>
              {matchingDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    close();
                    router.push(`/docs/${doc.id}`);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-2 cursor-pointer"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {doc.kind === "board" ? (
                      <LayoutGrid className="size-4 shrink-0 text-accent-warm" aria-hidden />
                    ) : (
                      <FileText className="size-4 shrink-0 text-brand" aria-hidden />
                    )}
                    <span className={cn("truncate font-medium", !doc.title && "italic text-muted")}>
                      {doc.title || (doc.kind === "board" ? "Panel sin título" : "Documento sin título")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-muted">
                    {doc.area && (
                      <span className="rounded bg-surface-2 px-1.5 py-0.5">{doc.area}</span>
                    )}
                    {doc.isFavorite && (
                      <Star className="size-3 fill-warning text-warning" aria-hidden />
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
