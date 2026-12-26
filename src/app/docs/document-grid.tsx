"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  Copy,
  Eye,
  FileText,
  Folder,
  LayoutGrid,
  Loader2,
  LogOut,
  Search,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Avatar, Button, cn } from "@/components/ui";
import { RelativeTime } from "@/components/relative-time";
import { CommandPalette } from "@/components/workspace/command-palette";
import type { DocumentKind, DocumentRole } from "@/lib/collab/protocol";
import {
  deleteDocument,
  duplicateDocumentAction,
  leaveDocument,
  setDocumentArea,
  toggleFavoriteDocument,
} from "./actions";

export interface DocumentSummary {
  id: string;
  title: string;
  preview: string;
  updatedAt: string;
  role: DocumentRole;
  kind: DocumentKind;
  area: string;
  isFavorite: boolean;
  ownerName: string;
  ownerColor: string;
}

const OWNERSHIP_FILTERS = [
  { id: "all", label: "Todos" },
  { id: "favorites", label: "Favoritos" },
  { id: "mine", label: "Míos" },
  { id: "shared", label: "Compartidos" },
] as const;

const KIND_FILTERS = [
  { id: "all", label: "Todo formato" },
  { id: "board", label: "Paneles" },
  { id: "document", label: "Documentos" },
] as const;

type OwnershipFilter = (typeof OWNERSHIP_FILTERS)[number]["id"];
type KindFilter = (typeof KIND_FILTERS)[number]["id"];

const ROLE_LABEL: Record<DocumentRole, string> = {
  owner: "Propietario",
  editor: "Editor",
  viewer: "Solo lectura",
};

export function DocumentGrid({ documents }: { documents: DocumentSummary[] }) {
  const [query, setQuery] = useState("");
  const [ownership, setOwnership] = useState<OwnershipFilter>("all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [areaFilter, setAreaFilter] = useState<string>("all");

  const counts = useMemo(
    () => ({
      boards: documents.filter((d) => d.kind === "board").length,
      docs: documents.filter((d) => d.kind === "document").length,
      favorites: documents.filter((d) => d.isFavorite).length,
    }),
    [documents],
  );

  const areas = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of documents) {
      const a = d.area.trim();
      if (a) map.set(a, (map.get(a) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [documents]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (ownership === "favorites" && !doc.isFavorite) return false;
      if (ownership === "mine" && doc.role !== "owner") return false;
      if (ownership === "shared" && doc.role === "owner") return false;
      if (kindFilter !== "all" && doc.kind !== kindFilter) return false;
      if (areaFilter !== "all" && doc.area.trim() !== areaFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.preview.toLowerCase().includes(q) ||
        doc.area.toLowerCase().includes(q) ||
        doc.ownerName.toLowerCase().includes(q)
      );
    });
  }, [documents, ownership, kindFilter, areaFilter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar por formato"
            className="flex gap-0.5 rounded-lg border border-line bg-surface-2 p-1 text-xs sm:text-sm"
          >
            {KIND_FILTERS.map((f) => {
              const count =
                f.id === "board" ? counts.boards : f.id === "document" ? counts.docs : documents.length;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setKindFilter(f.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer",
                    kindFilter === f.id
                      ? "bg-surface-elevated text-fg shadow-2xs"
                      : "text-muted hover:text-fg",
                  )}
                >
                  {f.label}
                  <span className="font-mono text-[11px] text-muted tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Filtrar por propiedad o favoritos"
            className="flex gap-0.5 rounded-lg border border-line bg-surface-2 p-1 text-xs sm:text-sm"
          >
            {OWNERSHIP_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOwnership(f.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer",
                  ownership === f.id
                    ? "bg-surface-elevated text-fg shadow-2xs"
                    : "text-muted hover:text-fg",
                )}
              >
                {f.id === "favorites" && (
                  <Star className="size-3.5 text-warning" aria-hidden />
                )}
                {f.label}
                {f.id === "favorites" && counts.favorites > 0 && (
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {counts.favorites}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <CommandPalette
            documents={documents}
            onSelectArea={(area) => setAreaFilter(area)}
          />
          <label className="relative block flex-1 lg:w-68">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <span className="sr-only">Buscar documentos o paneles</span>
            <input
              id="search-workspace"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar título, área o autor…"
              className="w-full rounded-lg border border-line bg-surface-elevated py-2 pr-3 pl-9 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
            />
          </label>
        </div>
      </div>

      {/* Filtro rápido por carpetas / áreas */}
      {areas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setAreaFilter("all")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors cursor-pointer",
              areaFilter === "all"
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface text-muted hover:text-fg",
            )}
          >
            <Folder className="size-3" aria-hidden />
            Todas las áreas
          </button>
          {areas.map(([areaName, count]) => (
            <button
              key={areaName}
              type="button"
              onClick={() => setAreaFilter(areaFilter === areaName ? "all" : areaName)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors cursor-pointer",
                areaFilter === areaName
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-line bg-surface text-muted hover:text-fg",
              )}
            >
              {areaName}
              <span className="font-mono text-[10px] opacity-75">{count}</span>
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState hasDocuments={documents.length > 0} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} />
          ))}
        </ul>
      )}
    </div>
  );
}

function DocumentCard({ doc }: { doc: DocumentSummary }) {
  const confirmRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [editingArea, setEditingArea] = useState(false);
  const [areaDraft, setAreaDraft] = useState(doc.area);
  const [error, setError] = useState<string | null>(null);
  const isOwner = doc.role === "owner";
  const canEditArea = doc.role === "owner" || doc.role === "editor";
  const isBoard = doc.kind === "board";
  const defaultName = isBoard ? "Panel sin título" : "Documento sin título";
  const title = doc.title || defaultName;

  const confirmRemove = () => {
    confirmRef.current?.close();
    startTransition(async () => {
      const result = await (isOwner ? deleteDocument(doc.id) : leaveDocument(doc.id));
      if (result?.error) setError(result.error);
    });
  };

  const toggleFav = () => {
    startTransition(async () => {
      const res = await toggleFavoriteDocument(doc.id, doc.isFavorite);
      if (res?.error) setError(res.error);
    });
  };

  const duplicate = () => {
    startTransition(async () => {
      const res = await duplicateDocumentAction(doc.id);
      if (res && "error" in res && res.error) setError(res.error);
    });
  };

  const saveArea = (e: React.FormEvent) => {
    e.preventDefault();
    setEditingArea(false);
    startTransition(async () => {
      const res = await setDocumentArea(doc.id, areaDraft);
      if (res?.error) setError(res.error);
    });
  };

  return (
    <li
      className={cn(
        "paper-card group relative flex flex-col rounded-2xl border border-line bg-surface-elevated transition-all hover:border-line-strong",
        pending && "pointer-events-none opacity-50",
      )}
    >
      <Link href={`/docs/${doc.id}`} className="flex flex-1 flex-col p-5 focus-visible:outline-none">
        <span
          className="absolute inset-0 rounded-2xl group-focus-within:ring-2 group-focus-within:ring-brand"
          aria-hidden
        />

        <div className="mb-3 flex flex-wrap items-center gap-2 pr-20 text-xs">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-semibold",
              isBoard
                ? "bg-accent-warm-soft text-accent-warm"
                : "bg-brand-soft text-brand",
            )}
          >
            {isBoard ? (
              <LayoutGrid className="size-3.5" aria-hidden />
            ) : (
              <FileText className="size-3.5" aria-hidden />
            )}
            {isBoard ? "Panel" : "Documento"}
          </span>
          <span className="text-muted">· {ROLE_LABEL[doc.role]}</span>
          {doc.role === "viewer" && <Eye className="size-3.5 text-muted" aria-hidden />}
        </div>

        <h3
          className={cn(
            "line-clamp-1 font-serif text-lg font-bold tracking-tight",
            !doc.title && "text-muted italic font-normal",
          )}
        >
          {title}
        </h3>

        <p className="mt-1.5 line-clamp-3 min-h-[3.75rem] text-sm leading-relaxed text-muted">
          {doc.preview || (isBoard ? "Panel listo para añadir indicadores y actividades" : "Documento vacío")}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={doc.ownerName} color={doc.ownerColor} size="xs" />
            <span className="truncate">{isOwner ? "Tú" : doc.ownerName}</span>
            {!isOwner && <Users className="size-3.5 shrink-0" aria-label="Compartido contigo" />}
          </span>
          <span className="shrink-0">
            <RelativeTime iso={doc.updatedAt} />
          </span>
        </div>
      </Link>

      {/* Chip de área / carpeta editable */}
      <div className="relative z-10 flex items-center gap-1.5 px-5 pb-3.5 text-[11px]">
        {editingArea ? (
          <form onSubmit={saveArea} className="flex w-full items-center gap-1">
            <input
              type="text"
              autoFocus
              maxLength={40}
              value={areaDraft}
              onChange={(e) => setAreaDraft(e.target.value)}
              onBlur={() => setEditingArea(false)}
              placeholder="Nombre del área…"
              className="min-w-0 flex-1 rounded border border-brand bg-surface px-2 py-0.5 text-[11px] focus:outline-none"
            />
          </form>
        ) : (
          <button
            type="button"
            disabled={!canEditArea}
            onClick={() => {
              setAreaDraft(doc.area);
              setEditingArea(true);
            }}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors",
              doc.area
                ? "bg-surface-2 text-fg"
                : "text-muted/75 hover:bg-surface-2 hover:text-fg",
              canEditArea ? "cursor-pointer" : "cursor-default",
            )}
          >
            <Folder className="size-3" aria-hidden />
            {doc.area || (canEditArea ? "Asignar área" : "Sin área")}
          </button>
        )}
      </div>

      {/* Acciones rápidas en esquina superior derecha */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5">
        <button
          type="button"
          onClick={toggleFav}
          title={doc.isFavorite ? "Quitar de favoritos" : "Marcar como favorito"}
          className={cn(
            "grid size-7 place-items-center rounded-lg transition cursor-pointer",
            doc.isFavorite
              ? "text-warning"
              : "text-muted opacity-100 hover:bg-surface-2 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100",
          )}
        >
          <Star className={cn("size-3.5", doc.isFavorite && "fill-warning")} aria-hidden />
        </button>

        <button
          type="button"
          onClick={duplicate}
          title="Duplicar archivo"
          className="grid size-7 place-items-center rounded-lg text-muted opacity-100 transition hover:bg-surface-2 hover:text-fg sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 cursor-pointer"
        >
          <Copy className="size-3.5" aria-hidden />
        </button>

        <button
          type="button"
          onClick={() => confirmRef.current?.showModal()}
          title={isOwner ? "Eliminar archivo" : "Salir del archivo"}
          className="grid size-7 place-items-center rounded-lg text-muted opacity-100 transition hover:bg-danger/10 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 cursor-pointer"
        >
          {isOwner ? <Trash2 className="size-3.5" aria-hidden /> : <LogOut className="size-3.5" aria-hidden />}
          <span className="sr-only">{isOwner ? "Eliminar" : "Salir"}</span>
        </button>
      </div>

      {error && <p className="px-5 pb-4 text-xs text-danger">{error}</p>}

      <dialog
        ref={confirmRef}
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface-elevated p-5 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === confirmRef.current) confirmRef.current.close();
        }}
      >
        <h3 className="font-serif text-lg font-bold">
          {isOwner ? "Eliminar archivo" : "Salir del archivo"}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {isOwner
            ? `¿Seguro que deseas eliminar «${title}» para todas las personas con acceso? Esta acción no se puede deshacer.`
            : `Perderás el acceso a «${title}» hasta que vuelvan a invitarte.`}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => confirmRef.current?.close()}>
            Cancelar
          </Button>
          <Button type="button" variant="danger" disabled={pending} onClick={confirmRemove}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {isOwner ? "Eliminar" : "Salir"}
          </Button>
        </div>
      </dialog>
    </li>
  );
}

function EmptyState({ hasDocuments }: { hasDocuments: boolean }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-16 text-center">
      <div className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-surface-2 text-muted">
        <LayoutGrid className="size-5" aria-hidden />
      </div>
      <p className="font-serif text-lg font-bold">
        {hasDocuments ? "Ningún archivo coincide con el filtro" : "Aún no tienes documentos ni paneles"}
      </p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
        {hasDocuments
          ? "Prueba a limpiar la búsqueda, cambiar el área o mostrar todos los formatos."
          : "Crea tu primer panel de seguimiento o redacta un documento colaborativo con el botón de arriba."}
      </p>
    </div>
  );
}
