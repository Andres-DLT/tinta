"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import {
  clearAllCachedDocs,
  loadCachedDocState,
  saveCachedDocState,
} from "@/lib/collab/local-cache";
import {
  CloseCode,
  encodeAuthProtocols,
  type PresenceUser,
} from "@/lib/collab/protocol";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface CollaborationSession {
  doc: Y.Doc;
  provider: WebsocketProvider;
}

export interface FatalError {
  code: number;
  message: string;
}

const MAX_AUTH_RETRIES = 3;
const CACHE_ORIGIN = Symbol("local-cache");

function describeClose(code: number): string {
  switch (code) {
    case CloseCode.Unauthorized:
      return "Tu sesión ha caducado. Vuelve a iniciar sesión para seguir trabajando.";
    case CloseCode.Forbidden:
      return "Ya no tienes acceso a este archivo.";
    case CloseCode.NotFound:
      return "Este archivo ya no existe.";
    case CloseCode.PermissionsChanged:
      return "Tus permisos en este archivo han cambiado. Actualizando vista…";
    case CloseCode.TooManyConnections:
      return "Se alcanzó el límite de conexiones activas en este archivo.";
    default:
      return "Se ha perdido la conexión con el servidor de colaboración.";
  }
}

/**
 * Crea el Y.Doc local, restaura caché offline en IndexedDB y gestiona el
 * WebSocket con el servidor de colaboración.
 *
 * - Autentica mediante `Sec-WebSocket-Protocol` (sin exponer el JWT en la URL).
 * - Si los permisos cambian en caliente (`4409`), refresca la ruta automáticamente.
 * - Protege cambios locales no sincronizados ante cierre accidental de pestaña.
 */
export function useCollaboration(documentId: string, selfUser?: PresenceUser) {
  const router = useRouter();
  const [session, setSession] = useState<CollaborationSession | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [synced, setSynced] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [fatal, setFatal] = useState<FatalError | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(env.collabUrl, documentId, doc, {
      connect: false,
      protocols: encodeAuthProtocols(undefined),
    });

    let cancelled = false;
    let authRetries = 0;
    let hasUnsyncedLocalEdits = false;
    let cacheTimer: ReturnType<typeof setTimeout> | undefined;

    if (selfUser) {
      provider.awareness.setLocalStateField("user", {
        id: selfUser.id,
        name: selfUser.name,
        color: selfUser.color,
      });
    }

    const coldTimer = setTimeout(() => {
      if (!cancelled && !provider.synced) setColdStart(true);
    }, 3200);

    const setToken = (token: string | undefined) => {
      provider.protocols = encodeAuthProtocols(token);
    };

    const scheduleLocalCacheSave = (origin: unknown) => {
      if (origin === CACHE_ORIGIN) return;
      if (origin !== provider) {
        if (!provider.synced) hasUnsyncedLocalEdits = true;
      }
      clearTimeout(cacheTimer);
      cacheTimer = setTimeout(() => {
        if (!cancelled) {
          void saveCachedDocState(documentId, Y.encodeStateAsUpdate(doc));
        }
      }, 600);
    };

    doc.on("update", (_update: Uint8Array, origin: unknown) => {
      scheduleLocalCacheSave(origin);
    });

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsyncedLocalEdits && !provider.synced) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    provider.on("status", ({ status: nextStatus }) => setStatus(nextStatus));
    provider.on("sync", (isSynced: boolean) => {
      setSynced(isSynced);
      if (isSynced) {
        authRetries = 0;
        hasUnsyncedLocalEdits = false;
        setColdStart(false);
      }
    });
    provider.on("closed", async ({ code }) => {
      if (code === CloseCode.Unauthorized && authRetries < MAX_AUTH_RETRIES) {
        authRetries++;
        const { data } = await supabase.auth.refreshSession();
        if (cancelled) return;
        if (data.session) {
          setToken(data.session.access_token);
          provider.connect();
          return;
        }
      }
      if (code === CloseCode.PermissionsChanged) {
        if (!cancelled) router.refresh();
        return;
      }
      if (!cancelled) setFatal({ code, message: describeClose(code) });
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (newSession?.access_token) setToken(newSession.access_token);
      if (event === "SIGNED_OUT") {
        void clearAllCachedDocs();
        provider.disconnect();
        setFatal({
          code: CloseCode.Unauthorized,
          message: describeClose(CloseCode.Unauthorized),
        });
      }
    });

    void Promise.all([loadCachedDocState(documentId), supabase.auth.getSession()]).then(
      ([cachedState, { data }]) => {
        if (cancelled) return;
        if (cachedState && cachedState.byteLength > 0) {
          try {
            Y.applyUpdate(doc, cachedState, CACHE_ORIGIN);
          } catch {
            // Caché corrupta: el servidor entregará el estado autoritativo.
          }
        }
        setToken(data.session?.access_token);
        provider.connect();
        setSession({ doc, provider });
      },
    );

    return () => {
      cancelled = true;
      clearTimeout(coldTimer);
      clearTimeout(cacheTimer);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      authListener.subscription.unsubscribe();
      provider.destroy();
      // y-websocket no destruye el Awareness (tiene su propio setInterval).
      provider.awareness.destroy();
      doc.destroy();
    };
  }, [documentId, router, selfUser]);

  return { session, status, synced, coldStart, fatal };
}
