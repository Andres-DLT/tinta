import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { UserMenu, UserMenuSkeleton } from "@/components/user-menu";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CreateResourceActions } from "./create-dialog";
import { DocumentGrid, type DocumentSummary } from "./document-grid";
import { RealtimeRefresh } from "./realtime-refresh";

export const metadata: Metadata = {
  title: "Espacio de trabajo",
  description: "Gestiona tus documentos y paneles compartidos en Tinta.",
};

export default function DocumentsPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-6">
          <Logo href="/docs" subtitle="Espacio de trabajo" />
          <div className="flex items-center gap-2.5">
            <ThemeToggle compact />
            <Suspense fallback={<UserMenuSkeleton />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-9 sm:px-6 sm:py-11">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold tracking-wider text-brand uppercase">
              Archivos colaborativos
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight">
              Documentos y paneles
            </h1>
            <p className="mt-1 text-sm text-muted">
              Todo lo que has creado o que otras áreas han compartido contigo, actualizado en vivo.
            </p>
          </div>
          <CreateResourceActions />
        </div>

        <Suspense fallback={<DocumentGridSkeleton />}>
          <DocumentList />
        </Suspense>
      </main>
    </div>
  );
}

async function DocumentList() {
  const user = await getCurrentUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("document_members")
    // `!documents_owner_id_fkey`: documents↔profiles también se relacionan a
    // través de document_members, así que hay que indicar la FK del propietario.
    .select(
      "role, documents(id, title, content_preview, kind, updated_at, owner:profiles!documents_owner_id_fkey(display_name, color))",
    )
    .eq("user_id", user.id);

  if (error) {
    return (
      <p className="rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm text-danger">
        No se pudieron cargar los archivos: {error.message}
      </p>
    );
  }

  const documents: DocumentSummary[] = (data ?? [])
    .flatMap(({ role, documents: doc }) =>
      doc
        ? [
            {
              id: doc.id,
              title: doc.title,
              preview: doc.content_preview,
              updatedAt: doc.updated_at,
              role,
              kind: doc.kind ?? "document",
              ownerName: doc.owner?.display_name ?? "Desconocido",
              ownerColor: doc.owner?.color ?? "#64748b",
            },
          ]
        : [],
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <>
      <RealtimeRefresh userId={user.id} />
      <DocumentGrid documents={documents} />
    </>
  );
}

function DocumentGridSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-80 animate-pulse rounded-lg bg-surface-2" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-48 animate-pulse rounded-2xl border border-line bg-surface-elevated" />
        ))}
      </div>
    </div>
  );
}
