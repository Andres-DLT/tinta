/**
 * Constantes compartidas entre el cliente (navegador) y el servidor WebSocket.
 * Este archivo no debe importar nada específico de Node ni del navegador.
 */

/** Tipos de mensaje del protocolo y-websocket (primer varUint de cada mensaje). */
export const MessageType = {
  Sync: 0,
  Awareness: 1,
  Auth: 2,
  QueryAwareness: 3,
  /** Mensaje servidor→cliente cuando cambia el rol en caliente sin cortar la sala. */
  RoleUpdate: 4,
} as const;

/**
 * Códigos de cierre propios (rango privado 4000-4999 de RFC 6455).
 * El cliente y-websocket considera permanentes los 4400-4499 y deja de
 * reconectar, emitiendo el evento `closed`.
 */
export const CloseCode = {
  BadRequest: 4400,
  Unauthorized: 4401,
  Forbidden: 4403,
  NotFound: 4404,
  /** El rol del usuario cambió mientras estaba conectado: hay que recargar. */
  PermissionsChanged: 4409,
  /** Límite de conexiones o tamaño de documento excedido. */
  TooManyConnections: 4429,
  /** El servidor se está reiniciando: reintentar (no está en el rango 44xx). */
  ServerRestart: 4500,
} as const;

export type CloseCodeValue = (typeof CloseCode)[keyof typeof CloseCode];

/** Nombre del Y.XmlFragment con el contenido rico (TipTap/ProseMirror). */
export const CONTENT_FIELD = "default";
/** Nombre del Y.Text con el título del documento o panel. */
export const TITLE_FIELD = "title";

/** Campos Yjs para paneles colaborativos (kind = 'board'). */
export const BOARD_SUMMARY_FIELD = "board_summary";
export const BOARD_METRICS_FIELD = "board_metrics";
export const BOARD_TASKS_FIELD = "board_tasks";
export const BOARD_DECISIONS_FIELD = "board_decisions";
export const BOARD_LINKS_FIELD = "board_links";
export const BOARD_META_FIELD = "board_meta";

export const MAX_TITLE_LENGTH = 200;
export const MAX_PREVIEW_LENGTH = 280;

export type DocumentRole = "owner" | "editor" | "viewer";
export type LinkAccess = "none" | "view" | "edit";
export type DocumentKind = "document" | "board";

export const canEdit = (role: DocumentRole) => role !== "viewer";

/** Paleta ejecutiva curada (contraste verificado para cursores y avatares). */
export const PROFILE_PALETTE = [
  "#1b4d89",
  "#c2451f",
  "#0f766e",
  "#b45309",
  "#be123c",
  "#0369a1",
  "#15803d",
  "#9a3412",
  "#1d4ed8",
  "#047857",
  "#a16207",
  "#b91c1c",
] as const;

/** Datos de usuario que viajan en el estado de awareness (presencia). */
export interface PresenceUser {
  id: string;
  name: string;
  color: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID_RE.test(value);

/** Valida URLs seguras para enlaces en documentos y recursos de paneles. */
export function sanitizeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const COLLAB_SUBPROTOCOL = "tinta-v1";
const AUTH_PROTOCOL_PREFIX = "tinta-auth.";

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string | null {
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Construye los subprotocolos WebSocket transportando el token fuera de la URL. */
export function encodeAuthProtocols(token: string | undefined): string[] {
  if (!token) return [COLLAB_SUBPROTOCOL];
  return [COLLAB_SUBPROTOCOL, `${AUTH_PROTOCOL_PREFIX}${toBase64Url(token)}`];
}

/** Extrae el token desde la cabecera `Sec-WebSocket-Protocol` si está presente. */
export function extractTokenFromProtocols(header: string | string[] | undefined): string | null {
  const raw = Array.isArray(header) ? header.join(",") : header;
  if (!raw) return null;
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(AUTH_PROTOCOL_PREFIX)) {
      const encoded = trimmed.slice(AUTH_PROTOCOL_PREFIX.length);
      return encoded ? fromBase64Url(encoded) : null;
    }
  }
  return null;
}
