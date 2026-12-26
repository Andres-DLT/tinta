"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Copy, Globe, Loader2, Lock, MailPlus, Share2, X } from "lucide-react";
import { Avatar, Button, cn } from "@/components/ui";
import { sendInviteEmailAction } from "@/app/docs/actions";
import type { DocumentRole, LinkAccess } from "@/lib/collab/protocol";
import { createClient } from "@/lib/supabase/client";

interface Member {
  userId: string;
  role: DocumentRole;
  name: string;
  email: string;
  color: string;
}

interface PendingInvite {
  email: string;
  role: "editor" | "viewer";
}

const ROLE_LABEL: Record<DocumentRole, string> = {
  owner: "Propietario",
  editor: "Editor",
  viewer: "Lector",
};

const LINK_LABEL: Record<LinkAccess, string> = {
  none: "Solo personas invitadas",
  view: "Cualquiera con el enlace puede ver",
  edit: "Cualquiera con el enlace puede editar",
};

function rpcErrorMessage(message: string) {
  if (message.includes("cannot_invite_self")) return "Ya eres el propietario de este archivo.";
  if (message.includes("not_owner")) return "Solo el propietario puede invitar personas.";
  if (message.includes("invalid_email")) return "Introduce una dirección de correo válida.";
  return "No se pudo completar la acción.";
}

const selectClass =
  "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-fg focus:border-brand focus:outline-none disabled:opacity-60";

export function ShareDialog({
  documentId,
  role,
  selfId,
  initialLinkAccess,
}: {
  documentId: string;
  role: DocumentRole;
  selfId: string;
  initialLinkAccess: LinkAccess;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const isOwner = role === "owner";

  const [members, setMembers] = useState<Member[] | null>(null);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [linkAccess, setLinkAccess] = useState<LinkAccess>(initialLinkAccess);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const loadAccess = useCallback(async () => {
    const [membersRes, invitesRes] = await Promise.all([
      supabase
        .from("document_members")
        .select("user_id, role, profiles(display_name, email, color)")
        .eq("document_id", documentId),
      supabase
        .from("document_invites")
        .select("email, role")
        .eq("document_id", documentId)
        .order("created_at", { ascending: true }),
    ]);

    if (membersRes.error) {
      setError("No se pudo cargar la lista de personas.");
      return;
    }

    const order: Record<DocumentRole, number> = { owner: 0, editor: 1, viewer: 2 };
    setMembers(
      (membersRes.data ?? [])
        .map((m) => ({
          userId: m.user_id,
          role: m.role,
          name: m.profiles?.display_name ?? "Usuario",
          email: m.profiles?.email ?? "",
          color: m.profiles?.color ?? "#64748b",
        }))
        .sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name)),
    );

    if (!invitesRes.error) {
      setPendingInvites(
        (invitesRes.data ?? []).map((inv) => ({
          email: inv.email,
          role: inv.role === "viewer" ? "viewer" : "editor",
        })),
      );
    }
  }, [supabase, documentId]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const open = () => {
    setError(null);
    setNotice(null);
    dialogRef.current?.showModal();
    void loadAccess();
  };

  const run = (action: () => Promise<{ error?: string; notice?: string } | null>) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const outcome = await action();
      if (outcome?.error) setError(outcome.error);
      if (outcome?.notice) setNotice(outcome.notice);
      await loadAccess();
    });
  };

  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    const target = email.trim();
    if (!target) return;
    run(async () => {
      const { data: status, error: rpcError } = await supabase.rpc("invite_document_member", {
        p_document_id: documentId,
        p_email: target,
        p_role: inviteRole,
      });
      if (rpcError) return { error: rpcErrorMessage(rpcError.message) };
      const mailResult = await sendInviteEmailAction({
        documentId,
        to: target,
        role: inviteRole,
        isPendingAccount: status === "pending",
        origin: window.location.origin,
      });
      setEmail("");
      const emailNote = mailResult.sent ? " Además, se envió un correo con el enlace directo." : "";
      if (status === "pending") {
        return {
          notice: `Invitación reservada para ${target.toLowerCase()}. Recibirá acceso automático en cuanto cree su cuenta.${emailNote}`,
        };
      }
      return { notice: `Se concedió acceso a ${target.toLowerCase()}.${emailNote}` };
    });
  };

  const changeRole = (userId: string, newRole: DocumentRole) =>
    run(async () => {
      const { error: updateError } = await supabase
        .from("document_members")
        .update({ role: newRole })
        .eq("document_id", documentId)
        .eq("user_id", userId);
      return updateError ? { error: "No se pudo cambiar el rol." } : null;
    });

  const removeMember = (userId: string) =>
    run(async () => {
      const { error: deleteError } = await supabase
        .from("document_members")
        .delete()
        .eq("document_id", documentId)
        .eq("user_id", userId);
      if (deleteError) return { error: "No se pudo quitar el acceso." };
      if (userId === selfId) router.push("/docs");
      return null;
    });

  const changePendingInviteRole = (targetEmail: string, newRole: "editor" | "viewer") =>
    run(async () => {
      const { error: updateError } = await supabase
        .from("document_invites")
        .update({ role: newRole })
        .eq("document_id", documentId)
        .eq("email", targetEmail);
      return updateError ? { error: "No se pudo actualizar la invitación." } : null;
    });

  const cancelPendingInvite = (targetEmail: string) =>
    run(async () => {
      const { error: deleteError } = await supabase
        .from("document_invites")
        .delete()
        .eq("document_id", documentId)
        .eq("email", targetEmail);
      return deleteError ? { error: "No se pudo cancelar la invitación." } : null;
    });

  const changeLinkAccess = (value: LinkAccess) =>
    run(async () => {
      const previous = linkAccess;
      setLinkAccess(value);
      const { error: updateError } = await supabase
        .from("documents")
        .update({ link_access: value })
        .eq("id", documentId);
      if (updateError) {
        setLinkAccess(previous);
        return { error: "No se pudo cambiar el acceso por enlace." };
      }
      return null;
    });

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/docs/${documentId}`);
    setCopied(true);
  };

  return (
    <>
      <Button onClick={open} className="shrink-0">
        <Share2 className="size-4" aria-hidden />
        <span className="hidden sm:inline">Compartir</span>
      </Button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(33rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface-elevated p-0 text-fg shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-serif text-lg font-bold">Compartir y gestionar accesos</h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Cerrar</span>
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          {isOwner && (
            <form onSubmit={invite} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Correo de la persona (con o sin cuenta)"
                aria-label="Correo de la persona a invitar"
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:bg-surface-elevated focus:ring-2 focus:ring-brand/20 focus:outline-none"
              />
              <div className="flex gap-2">
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as "editor" | "viewer")}
                  aria-label="Rol"
                  className={selectClass}
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Lector</option>
                </select>
                <Button type="submit" disabled={pending}>
                  {pending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <MailPlus className="size-4" aria-hidden />
                  )}
                  Invitar
                </Button>
              </div>
            </form>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
              {notice}
            </p>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
              Personas con acceso
            </h3>
            {members === null ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-11 animate-pulse rounded-lg bg-surface-2" />
                ))}
              </div>
            ) : (
              <ul className={cn("max-h-56 space-y-1 overflow-y-auto", pending && "opacity-70")}>
                {members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
                    <Avatar name={m.name} color={m.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {m.name}{" "}
                        {m.userId === selfId && <span className="font-normal text-muted">(tú)</span>}
                      </p>
                      <p className="truncate text-xs text-muted">{m.email}</p>
                    </div>
                    {isOwner && m.role !== "owner" ? (
                      <div className="flex items-center gap-1">
                        <select
                          value={m.role}
                          disabled={pending}
                          onChange={(e) => changeRole(m.userId, e.target.value as DocumentRole)}
                          aria-label={`Rol de ${m.name}`}
                          className={selectClass}
                        >
                          <option value="editor">Editor</option>
                          <option value="viewer">Lector</option>
                        </select>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => removeMember(m.userId)}
                          title="Quitar acceso"
                          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                        >
                          <X className="size-4" aria-hidden />
                          <span className="sr-only">Quitar acceso a {m.name}</span>
                        </button>
                      </div>
                    ) : !isOwner && m.userId === selfId ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => removeMember(m.userId)}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        Salir
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-muted">{ROLE_LABEL[m.role]}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {pendingInvites.length > 0 && (
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted uppercase">
                <Clock className="size-3.5 text-accent-warm" aria-hidden />
                Invitaciones pendientes de registro
              </h3>
              <ul className="space-y-1">
                {pendingInvites.map((inv) => (
                  <li
                    key={inv.email}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-line px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium">{inv.email}</span>
                    {isOwner ? (
                      <div className="flex items-center gap-1">
                        <select
                          value={inv.role}
                          disabled={pending}
                          onChange={(e) =>
                            changePendingInviteRole(
                              inv.email,
                              e.target.value as "editor" | "viewer",
                            )
                          }
                          className="rounded border border-line bg-surface px-2 py-1 text-xs"
                        >
                          <option value="editor">Editor</option>
                          <option value="viewer">Lector</option>
                        </select>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => cancelPendingInvite(inv.email)}
                          title="Cancelar invitación"
                          className="grid size-7 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    ) : (
                      <span className="text-muted">{ROLE_LABEL[inv.role]}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-xl border border-line bg-surface p-4">
            <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-muted uppercase">
              Acceso general mediante enlace
            </h3>
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                {linkAccess === "none" ? (
                  <Lock className="size-4" aria-hidden />
                ) : (
                  <Globe className="size-4 text-brand" aria-hidden />
                )}
              </span>
              {isOwner ? (
                <select
                  value={linkAccess}
                  disabled={pending}
                  onChange={(e) => changeLinkAccess(e.target.value as LinkAccess)}
                  aria-label="Acceso mediante enlace"
                  className={cn(selectClass, "min-w-0 flex-1")}
                >
                  {(Object.keys(LINK_LABEL) as LinkAccess[]).map((value) => (
                    <option key={value} value={value}>
                      {LINK_LABEL[value]}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="flex-1 text-sm text-muted">{LINK_LABEL[linkAccess]}</p>
              )}
            </div>
            <p className="mt-2 text-xs text-muted">
              Requiere iniciar sesión para identificar el cursor de cada participante.
            </p>
          </section>
        </div>

        <div className="flex justify-end border-t border-line px-5 py-4">
          <Button variant="secondary" onClick={copyLink}>
            {copied ? (
              <Check className="size-4 text-success" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? "Enlace copiado" : "Copiar enlace"}
          </Button>
        </div>
      </dialog>
    </>
  );
}
