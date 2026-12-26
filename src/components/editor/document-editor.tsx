"use client";

import Link from "next/link";
import { useEffect } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu, FloatingMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Selection } from "@tiptap/pm/state";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { CommentsDrawer } from "@/components/workspace/comments-drawer";
import { HistoryDrawer } from "@/components/workspace/history-drawer";
import { FileActionsMenu } from "@/components/workspace/save-template-dialog";
import {
  ArrowLeft,
  Bold,
  Code,
  Download,
  Eye,
  FileText,
  Heading2,
  Highlighter,
  Italic,
  List,
  ListChecks,
  Printer,
  Quote,
  RefreshCw,
  Underline,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonStyles, cn } from "@/components/ui";
import { labelColors } from "@/lib/color";
import {
  CONTENT_FIELD,
  TITLE_FIELD,
  canEdit,
  sanitizeLinkUrl,
  type DocumentRole,
  type LinkAccess,
  type PresenceUser,
} from "@/lib/collab/protocol";
import { ConnectionBadge } from "./connection-badge";
import { editorJsonToMarkdown } from "./doc-export";
import { HighlightMark } from "./highlight-mark";
import { Presence } from "./presence";
import { ShareDialog } from "./share-dialog";
import { TitleInput } from "./title-input";
import { Toolbar } from "./toolbar";
import { useCollaboration, type ConnectionStatus } from "./use-collaboration";

export interface DocumentEditorProps {
  documentId: string;
  role: DocumentRole;
  linkAccess: LinkAccess;
  user: PresenceUser;
}

export function DocumentEditor(props: DocumentEditorProps) {
  const { session, status, synced, coldStart, fatal } = useCollaboration(
    props.documentId,
    props.user,
  );

  if (fatal) {
    return (
      <CenteredMessage title="No se puede abrir el documento" text={fatal.message}>
        <Link href="/docs" className={cn(buttonStyles.base, buttonStyles.secondary)}>
          Volver a mi espacio
        </Link>
        <Button onClick={() => window.location.reload()}>
          <RefreshCw className="size-4" aria-hidden /> Reintentar
        </Button>
      </CenteredMessage>
    );
  }

  if (!session) return <EditorSkeleton />;
  return (
    <DocumentWorkspace
      {...props}
      doc={session.doc}
      provider={session.provider}
      awareness={session.provider.awareness}
      status={status}
      synced={synced}
      coldStart={coldStart}
    />
  );
}

/**
 * Lienzo editorial reutilizable (sirve tanto conectado al servidor WebSocket
 * como en la sala de demostración instantánea `/demo`).
 */
export function DocumentWorkspace({
  documentId,
  role,
  linkAccess,
  user,
  doc,
  provider,
  awareness,
  status,
  synced,
  coldStart = false,
  isDemo = false,
}: DocumentEditorProps & {
  doc: Y.Doc;
  provider: unknown;
  awareness: Awareness;
  status: ConnectionStatus;
  synced: boolean;
  coldStart?: boolean;
  isDemo?: boolean;
}) {
  const editable = canEdit(role);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable,
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          trailingNode: false,
          link: {
            openOnClick: "whenNotEditable",
            autolink: true,
            defaultProtocol: "https",
            isAllowedUri: (url) => sanitizeLinkUrl(url) !== null,
          },
        }),
        HighlightMark,
        CharacterCount,
        Placeholder.configure({
          placeholder: "Escribe aquí o usa el menú rápido en una línea vacía…",
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        TableKit.configure({ table: { resizable: true } }),
        Image.configure({ allowBase64: false }),
        Collaboration.configure({ document: doc, field: CONTENT_FIELD }),
        CollaborationCaret.configure({
          provider: provider as never,
          user: { name: user.name, color: user.color },
          render: (caretUser: { name?: string; color?: string }) => {
            const color = /^#[0-9a-f]{6}$/i.test(caretUser.color ?? "")
              ? caretUser.color!
              : "#1b4d89";
            const caret = document.createElement("span");
            caret.classList.add("collaboration-carets__caret");
            caret.style.borderColor = color;
            const label = document.createElement("div");
            label.classList.add("collaboration-carets__label");
            const colors = labelColors(color);
            label.style.backgroundColor = colors.background;
            label.style.color = colors.text;
            label.textContent = caretUser.name ?? "";
            caret.append(label);
            return caret;
          },
        }),
      ],
      editorProps: {
        attributes: {
          class: "font-serif",
          "aria-label": "Contenido del documento",
          spellcheck: "true",
        },
      },
    },
    [doc, provider],
  );

  useEffect(() => {
    if (editor && editor.isEditable !== editable) {
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  const stats = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return { words: 0, characters: 0 };
      const storage = e.storage as {
        characterCount?: { words?: () => number; characters?: () => number };
      };
      return {
        words: storage.characterCount?.words?.() ?? 0,
        characters: storage.characterCount?.characters?.() ?? 0,
      };
    },
  }) ?? { words: 0, characters: 0 };

  const readingMinutes = Math.max(1, Math.ceil(stats.words / 200));

  const handleExportMarkdown = () => {
    if (!editor) return;
    const title = doc.getText(TITLE_FIELD).toString().trim() || "documento-tinta";
    const md = editorJsonToMarkdown(title, editor.getJSON());
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "") || "documento"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      {!isDemo && (
        <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:px-5">
            <Link
              href="/docs"
              title="Volver a mi espacio"
              className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
            >
              <ArrowLeft className="size-4" aria-hidden />
              <span className="sr-only">Volver a mi espacio</span>
            </Link>

            <span className="hidden items-center gap-1 rounded-md bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand sm:inline-flex">
              <FileText className="size-3.5" aria-hidden />
              Documento
            </span>

            <div className="min-w-0 flex-1">
              <TitleInput
                ytext={doc.getText(TITLE_FIELD)}
                readOnly={!editable}
                onEnter={() => {
                  if (!editor) return;
                  editor.commands.setTextSelection(Selection.atStart(editor.state.doc).from);
                  editor.view.focus();
                }}
              />
            </div>

            {!editable && (
              <span className="hidden items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-muted lg:inline-flex">
                <Eye className="size-3.5" aria-hidden /> Solo lectura
              </span>
            )}

            <button
              type="button"
              onClick={handleExportMarkdown}
              title="Exportar a Markdown (.md)"
              className="hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg sm:grid cursor-pointer"
            >
              <Download className="size-4" aria-hidden />
              <span className="sr-only">Exportar a Markdown</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              title="Imprimir o guardar como PDF"
              className="hidden size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:bg-surface-2 hover:text-fg sm:grid cursor-pointer"
            >
              <Printer className="size-4" aria-hidden />
              <span className="sr-only">Imprimir o guardar PDF</span>
            </button>

            <CommentsDrawer documentId={documentId} role={role} self={user} isDemo={isDemo} />
            <HistoryDrawer documentId={documentId} role={role} isDemo={isDemo} />
            <FileActionsMenu documentId={documentId} isDemo={isDemo} />

            <ConnectionBadge status={status} synced={synced} />
            <Presence awareness={awareness} self={user} />
            <ThemeToggle compact />
            <ShareDialog
              documentId={documentId}
              role={role}
              selfId={user.id}
              initialLinkAccess={linkAccess}
            />
          </div>
          {editable && editor && (
            <div className="border-t border-line">
              <Toolbar editor={editor} />
            </div>
          )}
        </header>
      )}

      {isDemo && editable && editor && (
        <div className="no-print border-b border-line bg-surface">
          <Toolbar editor={editor} />
        </div>
      )}

      <main className="flex-1 px-3 py-6 sm:px-6 sm:py-10">
        {coldStart && !synced && (
          <div
            role="status"
            className="no-print mx-auto mb-5 max-w-[52rem] rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-fg"
          >
            <strong>Despertando el servidor de colaboración…</strong> En la demostración gratuita el
            arranque inicial puede tardar unos segundos. Puedes empezar a redactar: tus cambios
            quedan respaldados localmente y se sincronizarán al conectar.
          </div>
        )}

        <article
          className="paper-sheet print-sheet mx-auto min-h-[70vh] w-full max-w-[52rem] cursor-text rounded-2xl border border-line bg-surface-elevated px-6 py-10 sm:px-16 sm:py-14"
          onClick={(e) => {
            if (e.target === e.currentTarget) editor?.commands.focus("end");
          }}
        >
          {isDemo && (
            <div className="mb-6 border-b border-line pb-3">
              <TitleInput
                ytext={doc.getText(TITLE_FIELD)}
                readOnly={!editable}
                onEnter={() => {
                  if (!editor) return;
                  editor.commands.setTextSelection(Selection.atStart(editor.state.doc).from);
                  editor.view.focus();
                }}
              />
            </div>
          )}

          {!synced && !coldStart && (
            <p className="no-print mb-4 text-xs text-muted" role="status">
              Sincronizando contenido…
            </p>
          )}

          {editable && editor && (
            <>
              <BubbleMenu
                editor={editor}
                className="no-print flex items-center gap-0.5 rounded-xl border border-line bg-surface-elevated p-1 shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  title="Negrita"
                  className={cn(
                    "grid size-7 place-items-center rounded-md cursor-pointer",
                    editor.isActive("bold")
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <Bold className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  title="Cursiva"
                  className={cn(
                    "grid size-7 place-items-center rounded-md cursor-pointer",
                    editor.isActive("italic")
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <Italic className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleUnderline().run()}
                  title="Subrayado"
                  className={cn(
                    "grid size-7 place-items-center rounded-md cursor-pointer",
                    editor.isActive("underline")
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <Underline className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHighlight().run()}
                  title="Resaltar"
                  className={cn(
                    "grid size-7 place-items-center rounded-md cursor-pointer",
                    editor.isActive("highlight")
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <Highlighter className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleCode().run()}
                  title="Código"
                  className={cn(
                    "grid size-7 place-items-center rounded-md cursor-pointer",
                    editor.isActive("code")
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <Code className="size-3.5" aria-hidden />
                </button>
              </BubbleMenu>

              <FloatingMenu
                editor={editor}
                className="no-print flex items-center gap-0.5 rounded-xl border border-line bg-surface-elevated p-1 shadow-md"
              >
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  title="Subtítulo"
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <Heading2 className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  title="Lista"
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <List className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleTaskList().run()}
                  title="Lista de tareas"
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <ListChecks className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBlockquote().run()}
                  title="Cita"
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <Quote className="size-3.5" aria-hidden />
                </button>
              </FloatingMenu>
            </>
          )}

          <EditorContent editor={editor} />
        </article>

        <footer className="no-print mx-auto mt-3 flex max-w-[52rem] flex-wrap items-center justify-between gap-2 px-2 text-xs text-muted">
          <span className="font-mono tabular-nums">
            {stats.words} {stats.words === 1 ? "palabra" : "palabras"} · {stats.characters}{" "}
            caracteres · ~{readingMinutes} min de lectura
          </span>
          {!isDemo && (
            <div className="flex items-center gap-3 sm:hidden">
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="underline underline-offset-2"
              >
                Exportar .md
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="underline underline-offset-2"
              >
                Imprimir PDF
              </button>
            </div>
          )}
        </footer>
      </main>
    </div>
  );
}

export function EditorSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col" aria-busy>
      <div className="flex h-14 items-center gap-3 border-b border-line bg-surface px-4">
        <div className="size-9 rounded-lg bg-surface-2" />
        <div className="h-6 w-56 animate-pulse rounded bg-surface-2" />
        <div className="ml-auto h-9 w-28 animate-pulse rounded-lg bg-surface-2" />
      </div>
      <div className="flex-1 px-6 py-10">
        <div className="mx-auto h-[70vh] max-w-[52rem] animate-pulse rounded-2xl border border-line bg-surface-elevated" />
      </div>
    </div>
  );
}

export function CenteredMessage({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-20">
      <div className="paper-card max-w-md rounded-2xl border border-line bg-surface-elevated p-8 text-center">
        <h1 className="font-serif text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{text}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </main>
  );
}
