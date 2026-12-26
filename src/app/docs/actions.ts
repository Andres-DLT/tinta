"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PROFILE_PALETTE, isUuid, type DocumentKind } from "@/lib/collab/protocol";
import { sendInviteEmail } from "@/lib/email/invite-mailer";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { error?: string } | undefined;

export async function createDocument() {
  await createWorkspaceItem("document", null, "");
}

export async function createWorkspaceItem(
  kind: DocumentKind,
  templateId?: string | null,
  title?: string,
  area?: string,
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
  const cleanArea = (area ?? "").trim().slice(0, 40);
  if (cleanArea) {
    await supabase.rpc("set_document_area", { p_document_id: id, p_area: cleanArea });
  }
  redirect(`/docs/${id}`);
}

/** Alterna un archivo en la lista personal de favoritos del usuario. */
export async function toggleFavoriteDocument(
  documentId: string,
  currentlyFavorite: boolean,
): Promise<ActionResult> {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  const user = await getCurrentUser();
  const supabase = await createClient();

  if (currentlyFavorite) {
    const { error } = await supabase
      .from("document_favorites")
      .delete()
      .eq("user_id", user.id)
      .eq("document_id", documentId);
    if (error) return { error: "No se pudo quitar de favoritos." };
  } else {
    const { error } = await supabase
      .from("document_favorites")
      .insert({ user_id: user.id, document_id: documentId });
    if (error) return { error: "No se pudo marcar como favorito." };
  }
  refresh();
}

/** Asigna o limpia el área/carpeta de un documento o panel. */
export async function setDocumentArea(documentId: string, area: string): Promise<ActionResult> {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_document_area", {
    p_document_id: documentId,
    p_area: area.trim().slice(0, 40),
  });
  if (error) return { error: "No se pudo actualizar el área." };
  refresh();
}

/** Duplica un documento o panel existente en una copia privada nueva. */
export async function duplicateDocumentAction(documentId: string, title?: string) {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  await getCurrentUser();
  const supabase = await createClient();
  const { data: newId, error } = await supabase.rpc("duplicate_document", {
    p_document_id: documentId,
    p_title: (title ?? "").trim().slice(0, 200),
  });
  if (error || !newId) return { error: "No se pudo duplicar el archivo." };
  refresh();
  return { id: newId };
}

/** Guarda el estado actual de un archivo como plantilla reutilizable. */
export async function saveAsTemplateAction(
  documentId: string,
  name: string,
  subtitle: string,
  isShared: boolean,
): Promise<ActionResult> {
  if (!isUuid(documentId)) return { error: "Archivo no válido." };
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) return { error: "El nombre de la plantilla es obligatorio." };
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_as_template", {
    p_document_id: documentId,
    p_name: cleanName,
    p_subtitle: subtitle.trim().slice(0, 180),
    p_shared: isShared,
  });
  if (error) {
    if (error.message.includes("empty_document")) {
      return { error: "Guarda contenido en el archivo antes de convertirlo en plantilla." };
    }
    return { error: "No se pudo guardar la plantilla." };
  }
  refresh();
}

/** Crea un archivo nuevo a partir de una plantilla personalizada. */
export async function createFromCustomTemplateAction(
  templateId: string,
  title?: string,
  area?: string,
) {
  if (!isUuid(templateId)) throw new Error("Plantilla no válida.");
  await getCurrentUser();
  const supabase = await createClient();
  const { data: newId, error } = await supabase.rpc("create_document_from_template", {
    p_template_id: templateId,
    p_title: (title ?? "").trim().slice(0, 200),
    p_area: (area ?? "").trim().slice(0, 40),
  });
  if (error || !newId) throw new Error("No se pudo crear el archivo desde la plantilla.");
  redirect(`/docs/${newId}`);
}

export async function deleteCustomTemplateAction(templateId: string): Promise<ActionResult> {
  if (!isUuid(templateId)) return { error: "Plantilla no válida." };
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("workspace_templates").delete().eq("id", templateId);
  if (error) return { error: "No se pudo eliminar la plantilla." };
  refresh();
}

/** Envía correo de invitación si Resend está configurado en el servidor. */
export async function sendInviteEmailAction(input: {
  documentId: string;
  to: string;
  role: "editor" | "viewer";
  isPendingAccount: boolean;
  origin: string;
}) {
  if (!isUuid(input.documentId)) return { sent: false as const, reason: "failed" as const };
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("title")
    .eq("id", input.documentId)
    .maybeSingle();

  const safeOrigin = input.origin.startsWith("http")
    ? input.origin.replace(/\/$/, "")
    : "https://tinta-docs.vercel.app";

  return sendInviteEmail({
    to: input.to.trim().toLowerCase(),
    inviterName: user.name,
    documentTitle: doc?.title || "Archivo colaborativo",
    documentUrl: `${safeOrigin}/docs/${input.documentId}`,
    roleLabel: input.role === "editor" ? "Editor" : "Lector",
    isPendingAccount: input.isPendingAccount,
  });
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
