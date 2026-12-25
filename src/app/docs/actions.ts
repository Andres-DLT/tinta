"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PROFILE_PALETTE, isUuid, type DocumentKind } from "@/lib/collab/protocol";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { error?: string } | undefined;

export async function createDocument() {
  await createWorkspaceItem("document", null, "");
}

export async function createWorkspaceItem(
  kind: DocumentKind,
  templateId?: string | null,
  title?: string,
) {
  await getCurrentUser();
  const safeKind: DocumentKind = kind === "board" ? "board" : "document";
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_document", {
    p_title: (title ?? "").trim().slice(0, 200),
    p_kind: safeKind,
    p_template_id: templateId ?? null,
  });
  if (error || !id) throw new Error("No se pudo crear el archivo.");
  redirect(`/docs/${id}`);
}

/** Actualiza el nombre visible y color de cursor del propio perfil. */
export async function updateOwnProfile(displayName: string, color: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  const cleanName = displayName.trim().slice(0, 80);
  if (!cleanName) return { error: "El nombre no puede estar vacío." };
  const validColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : PROFILE_PALETTE[0];

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: cleanName, color: validColor })
    .eq("id", user.id);

  if (error) return { error: "No se pudo guardar el perfil." };
  refresh();
}

/** Elimina un documento o panel. RLS garantiza que solo el propietario pueda hacerlo. */
export async function deleteDocument(documentId: string): Promise<ActionResult> {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  await getCurrentUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("documents")
    .delete({ count: "exact" })
    .eq("id", documentId);
  if (error) return { error: "No se pudo eliminar el archivo." };
  if (count === 0) return { error: "Solo el propietario puede eliminar este archivo." };
  refresh();
}

/** Deja de tener acceso a un documento o panel compartido contigo. */
export async function leaveDocument(documentId: string): Promise<ActionResult> {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("document_members")
    .delete({ count: "exact" })
    .eq("document_id", documentId)
    .eq("user_id", user.id);
  if (error || count === 0) return { error: "No se pudo salir del archivo." };
  refresh();
}
