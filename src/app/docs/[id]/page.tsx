import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CollaborativeBoard } from "@/components/board/collaborative-board";
import type { LinkableWorkspaceDoc } from "@/components/board/board-canvas";
import { CenteredMessage, DocumentEditor, EditorSkeleton } from "@/components/editor/document-editor";
import { buttonStyles, cn } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/collab/protocol";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Archivo colaborativo" };

export default function DocumentPage({ params }: PageProps<"/docs/[id]">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <DocumentLoader params={params} />
    </Suspense>
  );
}

async function DocumentLoader({ params }: { params: PageProps<"/docs/[id]">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const user = await getCurrentUser();
  const supabase = await createClient();

  // Comprueba el acceso (y se une si el archivo se comparte por enlace).
  const { data, error } = await supabase.rpc("open_document", { p_document_id: id });
  const doc = data?.[0];

  if (error || !doc) {
    return (
      <CenteredMessage
        title="No tienes acceso a este archivo"
        text="Pide a su propietario que te invite por correo o que active el acceso mediante enlace."
      >
        <Link href="/docs" className={cn(buttonStyles.base, buttonStyles.primary)}>
          Ir a mi espacio
        </Link>
      </CenteredMessage>
    );
  }

  if (doc.kind === "board") {
    const { data: siblingRows } = await supabase
      .from("document_members")
      .select("documents(id, title, kind)")
      .eq("user_id", user.id);

    const availableDocs: LinkableWorkspaceDoc[] = (siblingRows ?? [])
      .flatMap((r) => (r.documents && r.documents.id !== id ? [r.documents] : []))
      .map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind ?? "document",
      }));

    return (
      <CollaborativeBoard
        key={id}
        documentId={id}
        role={doc.role}
        linkAccess={doc.link_access}
        user={{ id: user.id, name: user.name, color: user.color }}
        availableDocs={availableDocs}
      />
    );
  }

  return (
    <DocumentEditor
      key={id}
      documentId={id}
      role={doc.role}
      linkAccess={doc.link_access}
      user={{ id: user.id, name: user.name, color: user.color }}
    />
  );
}
