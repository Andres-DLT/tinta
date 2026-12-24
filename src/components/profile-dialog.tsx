"use client";

import { useRef, useState, useTransition } from "react";
import { Check, Loader2, LogOut, Settings2, X } from "lucide-react";
import { updateOwnProfile } from "@/app/docs/actions";
import { signOut } from "@/app/login/actions";
import { clearAllCachedDocs } from "@/lib/collab/local-cache";
import { PROFILE_PALETTE } from "@/lib/collab/protocol";
import { Avatar, Button, cn } from "./ui";

export function ProfileMenuControls({
  name,
  email,
  color,
}: {
  name: string;
  email: string;
  color: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draftName, setDraftName] = useState(name);
  const [draftColor, setDraftColor] = useState(color);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = () => {
    setDraftName(name);
    setDraftColor(color);
    setError(null);
    dialogRef.current?.showModal();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateOwnProfile(draftName, draftColor);
      if (res?.error) {
        setError(res.error);
        return;
      }
      dialogRef.current?.close();
    });
  };

  const handleSignOut = () => {
    startTransition(async () => {
      await clearAllCachedDocs();
      await signOut();
    });
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={open}
        title="Editar nombre y color de cursor"
        className="flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1 text-left transition-colors hover:border-line hover:bg-surface-2/70 cursor-pointer"
      >
        <div className="hidden text-right sm:block">
          <p className="text-sm leading-tight font-medium">{name}</p>
          <p className="text-xs leading-tight text-muted">{email}</p>
        </div>
        <Avatar name={name} color={color} />
      </button>

      <button
        type="button"
        onClick={handleSignOut}
        disabled={pending}
        title="Cerrar sesión"
        className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
      >
        <LogOut className="size-4" aria-hidden />
        <span className="sr-only">Cerrar sesión</span>
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(28rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings2 className="size-4 text-brand" aria-hidden />
            <h2 className="font-serif text-lg font-bold">Tu identidad colaborativa</h2>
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

        <form onSubmit={handleSave} className="space-y-5 p-5">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
            <Avatar name={draftName || name} color={draftColor} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{draftName || "Tu nombre"}</p>
              <p className="truncate text-xs text-muted">
                Así te ven tus colegas en cursores y paneles
              </p>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Nombre visible</span>
            <input
              type="text"
              required
              maxLength={80}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </label>

          <div className="space-y-2">
            <span className="block text-sm font-medium">Color de cursor y avatar</span>
            <div className="grid grid-cols-6 gap-2">
              {PROFILE_PALETTE.map((hex) => {
                const selected = draftColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setDraftColor(hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Color ${hex}`}
                    aria-pressed={selected}
                    className={cn(
                      "grid h-9 place-items-center rounded-lg text-white transition-transform hover:scale-105 cursor-pointer",
                      selected && "ring-2 ring-fg ring-offset-2 ring-offset-surface-elevated",
                    )}
                  >
                    {selected && <Check className="size-4" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </div>

          {error && <p className="text-xs text-danger">{error}</p>}

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={() => dialogRef.current?.close()}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Guardar cambios
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
