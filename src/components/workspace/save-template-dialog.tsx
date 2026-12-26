"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookmarkPlus, Copy, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui";
import { duplicateDocumentAction, saveAsTemplateAction } from "@/app/docs/actions";

export function FileActionsMenu({
  documentId,
  isDemo = false,
}: {
  documentId: string;
  isDemo?: boolean;
}) {
  const tplDialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [shared, setShared] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (isDemo) return null;

  const duplicate = () => {
    startTransition(async () => {
      const res = await duplicateDocumentAction(documentId);
      if (res && "id" in res && res.id) {
        router.push(`/docs/${res.id}`);
      }
    });
  };

  const saveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await saveAsTemplateAction(documentId, name, subtitle, shared);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice("Plantilla guardada. Ya aparece al crear un archivo nuevo.");
      setName("");
      setSubtitle("");
      setShared(false);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={duplicate}
        disabled={pending}
        title="Duplicar archivo"
        className="no-print hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg md:grid cursor-pointer disabled:opacity-50"
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        <span className="sr-only">Duplicar archivo</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setError(null);
          setNotice(null);
          tplDialogRef.current?.showModal();
        }}
        title="Guardar como plantilla"
        className="no-print hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg lg:grid cursor-pointer"
      >
        <BookmarkPlus className="size-3.5" aria-hidden />
        <span className="sr-only">Guardar como plantilla</span>
      </button>

      <dialog
        ref={tplDialogRef}
        className="m-auto w-[min(28rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === tplDialogRef.current) tplDialogRef.current.close();
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-serif text-lg font-bold">Guardar como plantilla</h2>
          <button
            type="button"
            onClick={() => tplDialogRef.current?.close()}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <form onSubmit={saveTemplate} className="space-y-4 p-5 text-sm">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted uppercase">Nombre</span>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Junta semanal de Operaciones"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted uppercase">Descripción breve</span>
            <input
              type="text"
              maxLength={180}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Qué incluye esta plantilla…"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={shared}
              onChange={(e) => setShared(e.target.checked)}
              className="accent-brand"
            />
            Compartir esta plantilla con todo el espacio
          </label>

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

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => tplDialogRef.current?.close()}>
              Cerrar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Guardar plantilla
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
