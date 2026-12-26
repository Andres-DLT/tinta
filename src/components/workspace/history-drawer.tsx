"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Clock, History, Loader2, RotateCcw, Save, X } from "lucide-react";
import { Avatar, Button, cn } from "@/components/ui";
import { RelativeTime } from "@/components/relative-time";
import { canEdit, type DocumentRole } from "@/lib/collab/protocol";
import { createClient } from "@/lib/supabase/client";

interface SnapshotRow {
  id: string;
  label: string;
  title: string;
  preview: string;
  kind: string;
  createdAt: string;
  authorName: string;
  authorColor: string;
}

const KIND_LABEL: Record<string, { text: string; className: string }> = {
  manual: { text: "Versión guardada", className: "bg-brand-soft text-brand" },
  auto: { text: "Automática", className: "bg-surface-2 text-muted" },
  restore: { text: "Respaldo previo", className: "bg-accent-warm-soft text-accent-warm" },
};

export function HistoryDrawer({
  documentId,
  role,
  isDemo = false,
}: {
  documentId: string;
  role: DocumentRole;
  isDemo?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [supabase] = useState(() => (isDemo ? null : createClient()));
  const [snapshots, setSnapshots] = useState<SnapshotRow[] | null>(null);
  const [label, setLabel] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const editable = canEdit(role);

  const loadSnapshots = useCallback(async () => {
    if (!supabase) {
      setSnapshots([]);
      return;
    }
    const { data, error: fetchError } = await supabase
      .from("document_snapshots")
      .select("id, label, title, preview, kind, created_at, profiles:created_by(display_name, color)")
      .eq("document_id", documentId)
      .order("created_at", { ascending: false })
      .limit(40);

    if (fetchError) {
      setError("No se pudo cargar el historial de versiones.");
      return;
    }

    setSnapshots(
      (data ?? []).map((row) => ({
        id: row.id,
        label: row.label,
        title: row.title,
        preview: row.preview,
        kind: row.kind,
        createdAt: row.created_at,
        authorName: row.profiles?.display_name ?? "Sistema",
        authorColor: row.profiles?.color ?? "#64748b",
      })),
    );
  }, [supabase, documentId]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`snapshots:${documentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "document_snapshots",
          filter: `document_id=eq.${documentId}`,
        },
        () => {
          if (dialogRef.current?.open) void loadSnapshots();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, documentId, loadSnapshots]);

  const open = () => {
    setError(null);
    setNotice(null);
    dialogRef.current?.showModal();
    void loadSnapshots();
  };

  const saveCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const { error: rpcError } = await supabase.rpc("create_document_snapshot", {
        p_document_id: documentId,
        p_label: label.trim() || "Punto de control manual",
        p_kind: "manual",
      });
      if (rpcError) {
        setError(
          rpcError.message.includes("empty_document")
            ? "Aún no hay contenido guardado en servidor para versionar."
            : "No se pudo guardar la versión.",
        );
        return;
      }
      setLabel("");
      setNotice("Versión guardada correctamente.");
      await loadSnapshots();
    });
  };

  const restore = (snapshotId: string) => {
    if (!supabase) return;
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const { data: ok, error: rpcError } = await supabase.rpc("restore_document_snapshot", {
        p_document_id: documentId,
        p_snapshot_id: snapshotId,
      });
      if (rpcError || !ok) {
        setError("No se pudo restaurar esta versión.");
        return;
      }
      setNotice("Versión restaurada. Recargando el archivo…");
      setTimeout(() => window.location.reload(), 650);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        title="Historial de versiones"
        className="no-print hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg sm:grid cursor-pointer"
      >
        <History className="size-4" aria-hidden />
        <span className="sr-only">Historial de versiones</span>
      </button>

      <dialog
        ref={dialogRef}
        className="m-0 ml-auto h-dvh max-h-dvh w-[min(26rem,100vw)] border-l border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <History className="size-4 text-brand" aria-hidden />
              <h2 className="font-serif text-lg font-bold">Historial de versiones</h2>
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

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {isDemo ? (
              <p className="rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
                En tu espacio con cuenta puedes guardar puntos de control con nombre y restaurar
                versiones anteriores sin perder el estado previo.
              </p>
            ) : (
              editable && (
                <form onSubmit={saveCheckpoint} className="space-y-2 rounded-xl border border-line bg-surface p-3.5">
                  <label className="block text-xs font-semibold">Guardar versión actual</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      maxLength={120}
                      placeholder="Ej. Cierre antes del comité"
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs focus:border-brand focus:outline-none"
                    />
                    <Button type="submit" disabled={pending} className="px-3 py-1.5 text-xs">
                      {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Save className="size-3.5" aria-hidden />}
                      Guardar
                    </Button>
                  </div>
                </form>
              )
            )}

            {error && (
              <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
                {notice}
              </p>
            )}

            {snapshots === null ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted">
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> Cargando versiones…
              </div>
            ) : snapshots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong p-6 text-center text-xs text-muted">
                <Clock className="mx-auto mb-2 size-5 text-muted/70" aria-hidden />
                No hay versiones guardadas todavía. Guarda un punto de control antes de cambios
                importantes.
              </div>
            ) : (
              <ul className="space-y-3">
                {snapshots.map((snap) => {
                  const badge = KIND_LABEL[snap.kind] ?? KIND_LABEL.manual;
                  return (
                    <li
                      key={snap.id}
                      className="space-y-2 rounded-xl border border-line bg-surface p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn("rounded-md px-2 py-0.5 text-[10px] font-semibold", badge.className)}>
                          {badge.text}
                        </span>
                        <span className="text-[11px] text-muted">
                          <RelativeTime iso={snap.createdAt} />
                        </span>
                      </div>

                      <p className="text-sm font-semibold">
                        {snap.label || snap.title || "Versión sin etiqueta"}
                      </p>

                      {snap.preview && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted">
                          {snap.preview}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2">
                        <span className="flex items-center gap-1.5 text-[11px] text-muted">
                          <Avatar name={snap.authorName} color={snap.authorColor} size="xs" />
                          {snap.authorName}
                        </span>

                        {editable && (
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => restore(snap.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-fg hover:border-brand hover:text-brand disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="size-3" aria-hidden />
                            Restaurar
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
