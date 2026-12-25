"use client";

import Link from "next/link";
import { ArrowLeft, Download, Eye, LayoutGrid, Printer, RefreshCw } from "lucide-react";
import { ConnectionBadge } from "@/components/editor/connection-badge";
import { CenteredMessage, EditorSkeleton } from "@/components/editor/document-editor";
import { Presence } from "@/components/editor/presence";
import { ShareDialog } from "@/components/editor/share-dialog";
import { TitleInput } from "@/components/editor/title-input";
import { useCollaboration } from "@/components/editor/use-collaboration";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonStyles, cn } from "@/components/ui";
import { boardToMarkdown, readBoardData } from "@/lib/collab/board-schema";
import {
  TITLE_FIELD,
  canEdit,
  type DocumentRole,
  type LinkAccess,
  type PresenceUser,
} from "@/lib/collab/protocol";
import { BoardCanvas, type LinkableWorkspaceDoc } from "./board-canvas";

export interface CollaborativeBoardProps {
  documentId: string;
  role: DocumentRole;
  linkAccess: LinkAccess;
  user: PresenceUser;
  availableDocs?: LinkableWorkspaceDoc[];
}

export function CollaborativeBoard({
  documentId,
  role,
  linkAccess,
  user,
  availableDocs = [],
}: CollaborativeBoardProps) {
  const { session, status, synced, coldStart, fatal } = useCollaboration(documentId, user);
  const editable = canEdit(role);

  if (fatal) {
    return (
      <CenteredMessage title="No se puede abrir el panel" text={fatal.message}>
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

  const { doc, provider } = session;

  const handleExportMarkdown = () => {
    const title = doc.getText(TITLE_FIELD).toString().trim() || "panel-tinta";
    const md = boardToMarkdown(title, readBoardData(doc));
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "") || "panel"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5">
          <Link
            href="/docs"
            title="Volver a mi espacio"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
          >
            <ArrowLeft className="size-4" aria-hidden />
            <span className="sr-only">Volver a mi espacio</span>
          </Link>

          <span className="hidden items-center gap-1 rounded-md bg-accent-warm-soft px-2 py-0.5 text-xs font-semibold text-accent-warm sm:inline-flex">
            <LayoutGrid className="size-3.5" aria-hidden />
            Panel
          </span>

          <div className="min-w-0 flex-1">
            <TitleInput
              ytext={doc.getText(TITLE_FIELD)}
              readOnly={!editable}
              placeholder="Panel sin título"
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
            title="Exportar panel a Markdown (.md)"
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

          <ConnectionBadge status={status} synced={synced} />
          <Presence awareness={provider.awareness} self={user} />
          <ThemeToggle compact />
          <ShareDialog
            documentId={documentId}
            role={role}
            selfId={user.id}
            initialLinkAccess={linkAccess}
          />
        </div>
      </header>

      <main className="flex-1 px-3 py-6 sm:px-6 sm:py-8">
        {coldStart && !synced && (
          <div
            role="status"
            className="no-print mx-auto mb-5 max-w-6xl rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-fg"
          >
            <strong>Despertando el servidor de colaboración…</strong> En la demostración gratuita el
            arranque inicial puede tardar unos segundos. Tus cambios quedan respaldados en este
            navegador y se sincronizarán automáticamente en cuanto conecte.
          </div>
        )}

        <BoardCanvas
          doc={doc}
          awareness={provider.awareness}
          user={user}
          editable={editable}
          availableDocs={availableDocs}
        />
      </main>
    </div>
  );
}
