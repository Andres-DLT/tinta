"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CheckCircle2,
  CornerDownRight,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, Button, cn } from "@/components/ui";
import { RelativeTime } from "@/components/relative-time";
import { canEdit, type DocumentRole, type PresenceUser } from "@/lib/collab/protocol";
import { createClient } from "@/lib/supabase/client";

interface CommentMember {
  userId: string;
  name: string;
  color: string;
}

interface CommentRow {
  id: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorColor: string;
  body: string;
  mentions: string[];
  resolved: boolean;
  createdAt: string;
}

function renderCommentBody(body: string, memberMap: Map<string, CommentMember>) {
  const parts = body.split(/(@[\p{L}0-9_.-]+)/gu);
  return parts.map((part, idx) => {
    if (part.startsWith("@")) {
      const token = part.slice(1).toLowerCase();
      const matched = [...memberMap.values()].some((m) =>
        m.name.toLowerCase().startsWith(token),
      );
      if (matched) {
        return (
          <span
            key={idx}
            className="rounded bg-brand-soft px-1 py-0.5 font-semibold text-brand"
          >
            {part}
          </span>
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

export function CommentsDrawer({
  documentId,
  role,
  self,
  isDemo = false,
}: {
  documentId: string;
  role: DocumentRole;
  self: PresenceUser;
  isDemo?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [supabase] = useState(() => (isDemo ? null : createClient()));
  const [comments, setComments] = useState<CommentRow[] | null>(null);
  const [members, setMembers] = useState<CommentMember[]>([]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const editable = canEdit(role);

  const memberMap = useMemo(() => {
    const map = new Map<string, CommentMember>();
    for (const m of members) map.set(m.userId, m);
    return map;
  }, [members]);

  const loadData = useCallback(async () => {
    if (!supabase) {
      setComments([
        {
          id: "demo-c1",
          parentId: null,
          authorId: "demo-carlos",
          authorName: "Carlos Ruiz",
          authorColor: "#c2451f",
          body: "@Laura ¿confirmamos la cifra de presupuesto antes de la junta?",
          mentions: [],
          resolved: false,
          createdAt: new Date(Date.now() - 18 * 60_000).toISOString(),
        },
        {
          id: "demo-c2",
          parentId: "demo-c1",
          authorId: self.id,
          authorName: self.name,
          authorColor: self.color,
          body: "Sí, ya actualicé el indicador con el cierre preliminar.",
          mentions: [],
          resolved: false,
          createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
        },
      ]);
      setMembers([
        { userId: self.id, name: self.name, color: self.color },
        { userId: "demo-carlos", name: "Carlos Ruiz", color: "#c2451f" },
        { userId: "demo-sofia", name: "Sofía Vega", color: "#0f766e" },
      ]);
      return;
    }

    const [commentsRes, membersRes] = await Promise.all([
      supabase
        .from("document_comments")
        .select("id, parent_id, author_id, body, mentions, resolved, created_at, profiles:author_id(display_name, color)")
        .eq("document_id", documentId)
        .order("created_at", { ascending: true }),
      supabase
        .from("document_members")
        .select("user_id, profiles(display_name, color)")
        .eq("document_id", documentId),
    ]);

    if (commentsRes.error) {
      setError("No se pudieron cargar los comentarios.");
      return;
    }

    setComments(
      (commentsRes.data ?? []).map((row) => ({
        id: row.id,
        parentId: row.parent_id,
        authorId: row.author_id,
        authorName: row.profiles?.display_name ?? "Colaborador",
        authorColor: row.profiles?.color ?? "#64748b",
        body: row.body,
        mentions: row.mentions ?? [],
        resolved: row.resolved,
        createdAt: row.created_at,
      })),
    );

    if (!membersRes.error) {
      setMembers(
        (membersRes.data ?? []).map((m) => ({
          userId: m.user_id,
          name: m.profiles?.display_name ?? "Colaborador",
          color: m.profiles?.color ?? "#64748b",
        })),
      );
    }
  }, [supabase, documentId, self]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`comments:${documentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "document_comments",
          filter: `document_id=eq.${documentId}`,
        },
        () => {
          void loadData();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, documentId, loadData]);

  const mentionMatch = draft.match(/@([\p{L}0-9_.-]*)$/u);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;
  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    return members
      .filter((m) => m.name.toLowerCase().includes(mentionQuery))
      .slice(0, 5);
  }, [members, mentionQuery]);

  const applyMention = (member: CommentMember) => {
    const firstToken = member.name.split(/\s+/)[0] || member.name;
    setDraft((prev) => prev.replace(/@[\p{L}0-9_.-]*$/u, `@${firstToken} `));
  };

  const open = () => {
    setError(null);
    dialogRef.current?.showModal();
    void loadData();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;

    const mentionedIds = members
      .filter((m) => {
        const firstToken = (m.name.split(/\s+/)[0] || m.name).toLowerCase();
        return clean.toLowerCase().includes(`@${firstToken}`);
      })
      .map((m) => m.userId);

    if (!supabase) {
      setComments((prev) => [
        ...(prev ?? []),
        {
          id: `demo-${Date.now()}`,
          parentId: replyTo,
          authorId: self.id,
          authorName: self.name,
          authorColor: self.color,
          body: clean,
          mentions: mentionedIds,
          resolved: false,
          createdAt: new Date().toISOString(),
        },
      ]);
      setDraft("");
      setReplyTo(null);
      return;
    }

    setError(null);
    startTransition(async () => {
      const { error: insertError } = await supabase.from("document_comments").insert({
        document_id: documentId,
        parent_id: replyTo,
        author_id: self.id,
        body: clean,
        mentions: mentionedIds,
      });
      if (insertError) {
        setError("No se pudo publicar el comentario.");
        return;
      }
      setDraft("");
      setReplyTo(null);
      await loadData();
    });
  };

  const toggleResolved = (comment: CommentRow) => {
    if (!supabase) {
      setComments((prev) =>
        (prev ?? []).map((c) => (c.id === comment.id ? { ...c, resolved: !c.resolved } : c)),
      );
      return;
    }
    startTransition(async () => {
      await supabase
        .from("document_comments")
        .update({
          resolved: !comment.resolved,
          resolved_by: !comment.resolved ? self.id : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", comment.id);
      await loadData();
    });
  };

  const deleteComment = (id: string) => {
    if (!supabase) {
      setComments((prev) => (prev ?? []).filter((c) => c.id !== id && c.parentId !== id));
      return;
    }
    startTransition(async () => {
      await supabase.from("document_comments").delete().eq("id", id);
      await loadData();
    });
  };

  const threads = useMemo(() => {
    const all = comments ?? [];
    const roots = all.filter((c) => !c.parentId && (showResolved || !c.resolved));
    return roots.map((root) => ({
      root,
      replies: all.filter((c) => c.parentId === root.id),
    }));
  }, [comments, showResolved]);

  const openCount = (comments ?? []).filter((c) => !c.parentId && !c.resolved).length;

  return (
    <>
      <button
        type="button"
        onClick={open}
        title="Comentarios y menciones"
        className="no-print relative hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg sm:grid cursor-pointer"
      >
        <MessageSquare className="size-4" aria-hidden />
        {openCount > 0 && (
          <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-accent-warm font-mono text-[9px] font-bold text-white">
            {openCount}
          </span>
        )}
        <span className="sr-only">Comentarios</span>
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
              <MessageSquare className="size-4 text-accent-warm" aria-hidden />
              <h2 className="font-serif text-lg font-bold">Comentarios</h2>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showResolved}
                  onChange={(e) => setShowResolved(e.target.checked)}
                  className="accent-brand"
                />
                Resueltos
              </label>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">Cerrar</span>
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {error && (
              <p className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger">
                {error}
              </p>
            )}

            {comments === null ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted">
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> Cargando comentarios…
              </div>
            ) : threads.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong p-6 text-center text-xs text-muted">
                No hay comentarios abiertos. Usa <code className="rounded bg-surface-2 px-1">@nombre</code>{" "}
                para mencionar a alguien del equipo.
              </div>
            ) : (
              threads.map(({ root, replies }) => (
                <article
                  key={root.id}
                  className={cn(
                    "space-y-2.5 rounded-xl border border-line bg-surface p-3.5",
                    root.resolved && "opacity-65",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Avatar name={root.authorName} color={root.authorColor} size="xs" />
                      <div className="leading-tight">
                        <p className="text-xs font-semibold">{root.authorName}</p>
                        <p className="text-[10px] text-muted">
                          <RelativeTime iso={root.createdAt} />
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {(editable || root.authorId === self.id) && (
                        <button
                          type="button"
                          onClick={() => toggleResolved(root)}
                          title={root.resolved ? "Reabrir hilo" : "Marcar como resuelto"}
                          className="grid size-7 place-items-center rounded text-muted hover:bg-surface-2 hover:text-success cursor-pointer"
                        >
                          {root.resolved ? (
                            <RotateCcw className="size-3.5" aria-hidden />
                          ) : (
                            <CheckCircle2 className="size-3.5" aria-hidden />
                          )}
                        </button>
                      )}
                      {(root.authorId === self.id || role === "owner") && (
                        <button
                          type="button"
                          onClick={() => deleteComment(root.id)}
                          title="Eliminar comentario"
                          className="grid size-7 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed whitespace-pre-wrap text-fg">
                    {renderCommentBody(root.body, memberMap)}
                  </p>

                  {replies.length > 0 && (
                    <div className="space-y-2 border-l-2 border-line pl-3 pt-1">
                      {replies.map((reply) => (
                        <div key={reply.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                              <Avatar name={reply.authorName} color={reply.authorColor} size="xs" />
                              {reply.authorName}
                              <span className="font-normal text-muted">
                                · <RelativeTime iso={reply.createdAt} />
                              </span>
                            </span>
                            {(reply.authorId === self.id || role === "owner") && (
                              <button
                                type="button"
                                onClick={() => deleteComment(reply.id)}
                                title="Eliminar respuesta"
                                className="text-muted hover:text-danger cursor-pointer"
                              >
                                <Trash2 className="size-3" aria-hidden />
                              </button>
                            )}
                          </div>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap text-fg">
                            {renderCommentBody(reply.body, memberMap)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setReplyTo(root.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline cursor-pointer"
                  >
                    <CornerDownRight className="size-3" aria-hidden />
                    Responder en hilo
                  </button>
                </article>
              ))
            )}
          </div>

          <form onSubmit={submit} className="relative space-y-2 border-t border-line bg-surface p-4">
            {mentionSuggestions.length > 0 && (
              <ul className="absolute right-4 bottom-full left-4 mb-1 overflow-hidden rounded-xl border border-line bg-surface-elevated shadow-lg">
                {mentionSuggestions.map((m) => (
                  <li key={m.userId}>
                    <button
                      type="button"
                      onClick={() => applyMention(m)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-surface-2 cursor-pointer"
                    >
                      <Avatar name={m.name} color={m.color} size="xs" />
                      <span className="font-medium">{m.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {replyTo && (
              <div className="flex items-center justify-between rounded-md bg-brand-soft px-2.5 py-1 text-[11px] text-brand">
                <span>Respondiendo en hilo…</span>
                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                  <X className="size-3" aria-hidden />
                </button>
              </div>
            )}

            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              placeholder="Escribe un comentario o usa @nombre para mencionar…"
              className="w-full resize-none rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs focus:border-brand focus:outline-none"
            />
            <div className="flex justify-end">
              <Button type="submit" disabled={pending || !draft.trim()} className="px-3 py-1.5 text-xs">
                {pending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Send className="size-3.5" aria-hidden />
                )}
                Publicar
              </Button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
