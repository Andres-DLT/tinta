"use client";

import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Check,
  Code,
  Code2,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui";
import { sanitizeLinkUrl } from "@/lib/collab/protocol";

function ToolbarButton({
  icon: Icon,
  label,
  shortcut,
  active,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-md transition-colors disabled:opacity-35 cursor-pointer",
        active ? "bg-brand-soft text-brand" : "text-muted hover:bg-surface-2 hover:text-fg",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />;

export function Toolbar({ editor }: { editor: Editor }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [imageDraft, setImageDraft] = useState("");
  const [imageAlt, setImageAlt] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      paragraph: e.isActive("paragraph"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      linkHref: (e.getAttributes("link").href as string | undefined) ?? "",
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      taskList: e.isActive("taskList"),
      blockquote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      inTable: e.isActive("table"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();
  const mod =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

  const openLinkEditor = () => {
    setLinkError(null);
    setLinkDraft(s.link ? s.linkHref : "https://");
    setLinkOpen((prev) => !prev);
  };

  const applyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safe = sanitizeLinkUrl(linkDraft);
    if (!safe) {
      setLinkError("Usa un enlace seguro (https://, http://, mailto: o ruta /docs/…).");
      return;
    }
    chain().extendMarkRange("link").setLink({ href: safe }).run();
    setLinkOpen(false);
    setLinkError(null);
  };

  const removeLink = () => {
    chain().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
    setLinkError(null);
  };

  const applyImage = (e: React.FormEvent) => {
    e.preventDefault();
    const safe = sanitizeLinkUrl(imageDraft);
    if (!safe || (!safe.startsWith("https://") && !safe.startsWith("http://") && !safe.startsWith("/"))) {
      setImageError("Usa una URL de imagen válida (https://…).");
      return;
    }
    chain().setImage({ src: safe, alt: imageAlt.trim() || "Imagen" }).run();
    setImageOpen(false);
    setImageDraft("");
    setImageAlt("");
    setImageError(null);
  };

  return (
    <div className="no-print">
      <div
        role="toolbar"
        aria-label="Formato"
        className="mx-auto flex max-w-6xl items-center gap-0.5 overflow-x-auto px-3 py-1.5 [scrollbar-width:none]"
      >
        <ToolbarButton
          icon={Undo2}
          label="Deshacer"
          shortcut={`${mod}+Z`}
          disabled={!s.canUndo}
          onClick={() => chain().undo().run()}
        />
        <ToolbarButton
          icon={Redo2}
          label="Rehacer"
          shortcut={`${mod}+Shift+Z`}
          disabled={!s.canRedo}
          onClick={() => chain().redo().run()}
        />
        <Divider />
        <ToolbarButton
          icon={Pilcrow}
          label="Texto normal"
          active={s.paragraph}
          onClick={() => chain().setParagraph().run()}
        />
        <ToolbarButton
          icon={Heading1}
          label="Título 1"
          active={s.h1}
          onClick={() => chain().toggleHeading({ level: 1 }).run()}
        />
        <ToolbarButton
          icon={Heading2}
          label="Título 2"
          active={s.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
        />
        <ToolbarButton
          icon={Heading3}
          label="Título 3"
          active={s.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        />
        <Divider />
        <ToolbarButton
          icon={Bold}
          label="Negrita"
          shortcut={`${mod}+B`}
          active={s.bold}
          onClick={() => chain().toggleBold().run()}
        />
        <ToolbarButton
          icon={Italic}
          label="Cursiva"
          shortcut={`${mod}+I`}
          active={s.italic}
          onClick={() => chain().toggleItalic().run()}
        />
        <ToolbarButton
          icon={Underline}
          label="Subrayado"
          shortcut={`${mod}+U`}
          active={s.underline}
          onClick={() => chain().toggleUnderline().run()}
        />
        <ToolbarButton
          icon={Strikethrough}
          label="Tachado"
          active={s.strike}
          onClick={() => chain().toggleStrike().run()}
        />
        <ToolbarButton
          icon={Highlighter}
          label="Resaltar"
          shortcut={`${mod}+Shift+H`}
          active={s.highlight}
          onClick={() => chain().toggleHighlight().run()}
        />
        <ToolbarButton
          icon={Code}
          label="Código en línea"
          active={s.code}
          onClick={() => chain().toggleCode().run()}
        />
        <ToolbarButton
          icon={Link2}
          label={s.link ? "Editar enlace" : "Insertar enlace"}
          active={s.link || linkOpen}
          onClick={openLinkEditor}
        />
        <Divider />
        <ToolbarButton
          icon={List}
          label="Lista con viñetas"
          active={s.bulletList}
          onClick={() => chain().toggleBulletList().run()}
        />
        <ToolbarButton
          icon={ListOrdered}
          label="Lista numerada"
          active={s.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
        />
        <ToolbarButton
          icon={ListChecks}
          label="Lista de tareas"
          active={s.taskList}
          onClick={() => chain().toggleTaskList().run()}
        />
        <Divider />
        <ToolbarButton
          icon={Table2}
          label="Insertar tabla"
          active={s.inTable}
          onClick={() =>
            chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        />
        <ToolbarButton
          icon={ImagePlus}
          label="Insertar imagen"
          active={imageOpen}
          onClick={() => {
            setLinkOpen(false);
            setImageError(null);
            setImageOpen((v) => !v);
          }}
        />
        <ToolbarButton
          icon={Quote}
          label="Cita"
          active={s.blockquote}
          onClick={() => chain().toggleBlockquote().run()}
        />
        <ToolbarButton
          icon={Code2}
          label="Bloque de código"
          active={s.codeBlock}
          onClick={() => chain().toggleCodeBlock().run()}
        />
        <ToolbarButton
          icon={Minus}
          label="Línea divisoria"
          onClick={() => chain().setHorizontalRule().run()}
        />
      </div>

      {s.inTable && (
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-1.5 border-t border-line bg-surface-2/60 px-4 py-1.5 text-[11px]">
          <span className="font-semibold text-muted">Tabla:</span>
          <button
            type="button"
            onClick={() => chain().addRowAfter().run()}
            className="rounded border border-line bg-surface px-2 py-0.5 hover:border-brand cursor-pointer"
          >
            + Fila
          </button>
          <button
            type="button"
            onClick={() => chain().deleteRow().run()}
            className="rounded border border-line bg-surface px-2 py-0.5 hover:border-danger hover:text-danger cursor-pointer"
          >
            − Fila
          </button>
          <button
            type="button"
            onClick={() => chain().addColumnAfter().run()}
            className="rounded border border-line bg-surface px-2 py-0.5 hover:border-brand cursor-pointer"
          >
            + Columna
          </button>
          <button
            type="button"
            onClick={() => chain().deleteColumn().run()}
            className="rounded border border-line bg-surface px-2 py-0.5 hover:border-danger hover:text-danger cursor-pointer"
          >
            − Columna
          </button>
          <button
            type="button"
            onClick={() => chain().deleteTable().run()}
            className="inline-flex items-center gap-1 rounded border border-danger/25 bg-danger/10 px-2 py-0.5 text-danger cursor-pointer"
          >
            <Trash2 className="size-3" aria-hidden /> Eliminar tabla
          </button>
        </div>
      )}

      {imageOpen && (
        <form
          onSubmit={applyImage}
          className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 border-t border-line bg-surface-elevated px-4 py-2 text-xs"
        >
          <span className="font-medium text-muted">Imagen:</span>
          <input
            type="text"
            autoFocus
            value={imageDraft}
            onChange={(e) => setImageDraft(e.target.value)}
            placeholder="https://… (URL directa de imagen)"
            className="min-w-48 flex-1 rounded-md border border-line bg-surface px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
          />
          <input
            type="text"
            value={imageAlt}
            onChange={(e) => setImageAlt(e.target.value)}
            placeholder="Descripción (opcional)"
            className="w-40 rounded-md border border-line bg-surface px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-brand px-2.5 py-1 font-medium text-brand-fg cursor-pointer"
          >
            <Check className="size-3.5" aria-hidden /> Insertar
          </button>
          <button
            type="button"
            onClick={() => setImageOpen(false)}
            aria-label="Cerrar editor de imagen"
            className="grid size-6 place-items-center rounded text-muted hover:bg-surface-2 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden />
          </button>
          {imageError && <p className="w-full text-danger">{imageError}</p>}
        </form>
      )}

      {linkOpen && (
        <form
          onSubmit={applyLink}
          className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 border-t border-line bg-surface-elevated px-4 py-2 text-xs"
        >
          <span className="font-medium text-muted">Enlace:</span>
          <input
            type="text"
            autoFocus
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            placeholder="https://empresa.com o /docs/…"
            className="min-w-48 flex-1 rounded-md border border-line bg-surface px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-brand px-2.5 py-1 font-medium text-brand-fg cursor-pointer"
          >
            <Check className="size-3.5" aria-hidden /> Aplicar
          </button>
          {s.link && (
            <>
              <a
                href={s.linkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-muted hover:text-fg"
              >
                <ExternalLink className="size-3.5" aria-hidden /> Abrir
              </a>
              <button
                type="button"
                onClick={removeLink}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-danger hover:bg-danger/10 cursor-pointer"
              >
                <Link2Off className="size-3.5" aria-hidden /> Quitar
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setLinkOpen(false)}
            aria-label="Cerrar editor de enlace"
            className="grid size-6 place-items-center rounded text-muted hover:bg-surface-2 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden />
          </button>
          {linkError && <p className="w-full text-danger">{linkError}</p>}
        </form>
      )}
    </div>
  );
}
