import { WebSocket } from "ws";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import {
  CloseCode,
  MessageType,
  canEdit,
  type DocumentKind,
} from "../src/lib/collab/protocol";
import { seedInitialDoc } from "../src/lib/collab/templates";
import { getPreview, getTitle } from "./doc-text";
import type { AuthContext, LoadedDocument, Logger, Persistence } from "./types";

/** Tamaño máximo del estado de awareness (cursor, nombre…) por cliente. */
const MAX_AWARENESS_STATE_BYTES = 8 * 1024;

/** Origen de la transacción con la que cargamos el estado persistido. */
const LOAD_ORIGIN = Symbol("load");

export interface RoomOptions {
  /** Espera tras el último cambio antes de guardar. */
  saveDebounceMs: number;
  /** Tiempo máximo que un cambio puede quedar sin guardar con edición continua. */
  saveMaxWaitMs: number;
  /** Tamaño máximo estimado del documento CRDT en memoria (bytes). */
  maxDocBytes?: number;
  /** Límite de mensajes por segundo por conexión para evitar inundaciones. */
  maxMessagesPerSecond?: number;
}

interface Connection {
  ws: WebSocket;
  auth: AuthContext;
  /** clientIDs de awareness que pertenecen a esta conexión. */
  clientIds: Set<number>;
  windowStart: number;
  windowCount: number;
}

type AwarenessChange = { added: number[]; updated: number[]; removed: number[] };

function encodeMessage(type: number, write: (encoder: encoding.Encoder) => void) {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  write(encoder);
  return encoding.toUint8Array(encoder);
}

/**
 * Un documento o panel abierto en memoria: el Y.Doc autoritativo, la presencia
 * (awareness) y las conexiones WebSocket de quienes colaboran en él.
 */
export class Room {
  readonly doc = new Y.Doc();
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  readonly kind: DocumentKind;
  private readonly conns = new Map<WebSocket, Connection>();

  /** Referencias activas (conexiones + conexiones a punto de entrar). */
  refs = 0;
  destroyed = false;

  private dirty = false;
  private firstDirtyAt = 0;
  private saveTimer: NodeJS.Timeout | null = null;
  private saving: Promise<void> | null = null;
  private saveFailures = 0;
  private approxBytes = 0;
  private pendingUpdates: Uint8Array[] = [];
  private uncompactedCount = 0;
  private lastUpdateId: number | null = null;

  private static readonly COMPACT_AFTER_UPDATES = 20;

  constructor(
    readonly id: string,
    initial: LoadedDocument,
    private readonly persistence: Persistence,
    private readonly logger: Logger,
    private readonly options: RoomOptions,
    private readonly onIdle: (room: Room) => void,
  ) {
    this.kind = initial.kind === "board" ? "board" : "document";
    let seededFromTemplate = false;

    if (initial.state && initial.state.length > 0) {
      Y.applyUpdate(this.doc, initial.state, LOAD_ORIGIN);
      this.approxBytes = initial.state.byteLength;
    }

    if (initial.updates && initial.updates.length > 0) {
      for (const delta of initial.updates) {
        if (delta.byteLength > 0) {
          Y.applyUpdate(this.doc, delta, LOAD_ORIGIN);
          this.approxBytes += delta.byteLength;
          this.uncompactedCount++;
        }
      }
      this.lastUpdateId = initial.lastUpdateId ?? null;
    }

    if (!initial.state?.length && !initial.updates?.length) {
      seedInitialDoc(this.doc, {
        title: initial.title,
        kind: this.kind,
        templateId: initial.templateId,
        origin: LOAD_ORIGIN,
      });
      if (initial.templateId && getPreview(this.doc, this.kind).length > 0) {
        seededFromTemplate = true;
      }
    }

    // El servidor no tiene estado de presencia propio.
    this.awareness.setLocalState(null);
    this.doc.on("update", this.handleDocUpdate);
    this.awareness.on("update", this.handleAwarenessUpdate);

    if (seededFromTemplate) {
      this.scheduleSave();
    }
  }

  get connectionCount() {
    return this.conns.size;
  }

  countUserConnections(userId: string): number {
    let count = 0;
    for (const conn of this.conns.values()) {
      if (conn.auth.user.id === userId) count++;
    }
    return count;
  }

  /** Usuarios conectados (para métricas/depuración). */
  get users() {
    return [...this.conns.values()].map((c) => ({ ...c.auth.user, role: c.auth.role }));
  }

  addConnection(ws: WebSocket, auth: AuthContext, onClose: () => void) {
    const conn: Connection = {
      ws,
      auth,
      clientIds: new Set(),
      windowStart: Date.now(),
      windowCount: 0,
    };
    this.conns.set(ws, conn);

    ws.on("message", (data, isBinary) => {
      if (!isBinary) {
        ws.close(CloseCode.BadRequest, "Se esperan mensajes binarios");
        return;
      }
      if (!this.checkRateLimit(conn)) {
        ws.close(CloseCode.TooManyConnections, "Demasiados mensajes por segundo");
        return;
      }
      this.handleMessage(conn, toUint8Array(data));
    });
    ws.on("close", () => {
      this.removeConnection(conn);
      onClose();
    });
    ws.on("error", (err) => {
      this.logger.warn("Error en WebSocket", { room: this.id, error: err.message });
    });

    // Paso 1 de la sincronización: pedimos al cliente lo que nos falte...
    this.send(ws, encodeMessage(MessageType.Sync, (e) => syncProtocol.writeSyncStep1(e, this.doc)));
    // ...y le enviamos quién está conectado ahora mismo.
    const states = this.awareness.getStates();
    if (states.size > 0) {
      this.send(
        ws,
        encodeMessage(MessageType.Awareness, (e) =>
          encoding.writeVarUint8Array(
            e,
            awarenessProtocol.encodeAwarenessUpdate(this.awareness, [...states.keys()]),
          ),
        ),
      );
    }
  }

  private checkRateLimit(conn: Connection): boolean {
    const maxPerSec = this.options.maxMessagesPerSecond ?? 240;
    const now = Date.now();
    if (now - conn.windowStart >= 1000) {
      conn.windowStart = now;
      conn.windowCount = 1;
      return true;
    }
    conn.windowCount++;
    return conn.windowCount <= maxPerSec;
  }

  private removeConnection(conn: Connection) {
    if (!this.conns.delete(conn.ws)) return;
    if (conn.clientIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(this.awareness, [...conn.clientIds], null);
    }
  }

  private handleMessage(conn: Connection, data: Uint8Array) {
    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);

      switch (type) {
        case MessageType.Sync: {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MessageType.Sync);
          const syncType = decoding.readVarUint(decoder);

          if (syncType === syncProtocol.messageYjsSyncStep1) {
            // El cliente nos dice qué tiene; respondemos con lo que le falta.
            syncProtocol.readSyncStep1(decoder, encoder, this.doc);
          } else if (
            syncType === syncProtocol.messageYjsSyncStep2 ||
            syncType === syncProtocol.messageYjsUpdate
          ) {
            // Los lectores (viewer) no pueden modificar el documento:
            // ignoramos sus actualizaciones en el servidor.
            if (canEdit(conn.auth.role)) {
              const maxDocBytes = this.options.maxDocBytes ?? 2 * 1024 * 1024;
              if (this.approxBytes + data.byteLength > maxDocBytes) {
                const compacted = Y.encodeStateAsUpdate(this.doc).byteLength;
                this.approxBytes = compacted;
                if (compacted + data.byteLength > maxDocBytes) {
                  conn.ws.close(CloseCode.TooManyConnections, "Límite de tamaño del documento alcanzado");
                  return;
                }
              }
              syncProtocol.readSyncStep2(decoder, this.doc, conn.ws, (err) => {
                throw err;
              });
            }
          } else {
            throw new Error(`Tipo de mensaje sync desconocido: ${syncType}`);
          }

          if (encoding.length(encoder) > 1) {
            this.send(conn.ws, encoding.toUint8Array(encoder));
          }
          break;
        }

        case MessageType.Awareness: {
          const update = decoding.readVarUint8Array(decoder);
          const sanitized = this.sanitizeAwarenessUpdate(conn, update);
          if (sanitized) {
            awarenessProtocol.applyAwarenessUpdate(this.awareness, sanitized, conn.ws);
          }
          break;
        }

        case MessageType.QueryAwareness: {
          const clients = [...this.awareness.getStates().keys()];
          this.send(
            conn.ws,
            encodeMessage(MessageType.Awareness, (e) =>
              encoding.writeVarUint8Array(
                e,
                awarenessProtocol.encodeAwarenessUpdate(this.awareness, clients),
              ),
            ),
          );
          break;
        }

        default:
          throw new Error(`Tipo de mensaje desconocido: ${type}`);
      }
    } catch (err) {
      this.logger.warn("Mensaje inválido; se cierra la conexión", {
        room: this.id,
        user: conn.auth.user.id,
        error: err instanceof Error ? err.message : String(err),
      });
      conn.ws.close(CloseCode.BadRequest, "Mensaje inválido");
    }
  }

  /**
   * Reescribe una actualización de awareness para que:
   *  - el campo `user` (nombre, color, id) sea siempre el del usuario autenticado
   *    (nadie puede suplantar a otra persona en los cursores), y
   *  - una conexión no pueda modificar la presencia de clientes ajenos.
   */
  private sanitizeAwarenessUpdate(conn: Connection, update: Uint8Array): Uint8Array | null {
    const decoder = decoding.createDecoder(update);
    const entries: Array<{ clientId: number; clock: number; state: string }> = [];
    const len = decoding.readVarUint(decoder);

    for (let i = 0; i < len; i++) {
      const clientId = decoding.readVarUint(decoder);
      const clock = decoding.readVarUint(decoder);
      const rawState = decoding.readVarString(decoder);

      const owner = this.findClientOwner(clientId);
      if (owner && owner !== conn) {
        // Mismo usuario reconectando (p. ej. tras un corte de red): traspasamos.
        if (owner.auth.user.id !== conn.auth.user.id) continue;
        owner.clientIds.delete(clientId);
      }

      if (rawState.length > MAX_AWARENESS_STATE_BYTES) continue;
      const parsed: unknown = JSON.parse(rawState);
      const state =
        parsed !== null && typeof parsed === "object"
          ? { ...(parsed as Record<string, unknown>), user: { ...conn.auth.user, role: conn.auth.role } }
          : null;

      entries.push({ clientId, clock, state: JSON.stringify(state) });
    }

    if (entries.length === 0) return null;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, entries.length);
    for (const entry of entries) {
      encoding.writeVarUint(encoder, entry.clientId);
      encoding.writeVarUint(encoder, entry.clock);
      encoding.writeVarString(encoder, entry.state);
    }
    return encoding.toUint8Array(encoder);
  }

  private findClientOwner(clientId: number) {
    for (const conn of this.conns.values()) {
      if (conn.clientIds.has(clientId)) return conn;
    }
    return undefined;
  }

  private handleDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === LOAD_ORIGIN) return;
    this.approxBytes += update.byteLength;
    this.pendingUpdates.push(update);
    const message = encodeMessage(MessageType.Sync, (e) => syncProtocol.writeUpdate(e, update));
    for (const conn of this.conns.values()) {
      if (conn.ws !== origin) this.send(conn.ws, message);
    }
    this.scheduleSave();
  };

  private handleAwarenessUpdate = ({ added, updated, removed }: AwarenessChange, origin: unknown) => {
    const source = origin instanceof WebSocket ? this.conns.get(origin) : undefined;
    if (source) {
      for (const id of added) source.clientIds.add(id);
      for (const id of updated) source.clientIds.add(id);
      for (const id of removed) source.clientIds.delete(id);
    }
    const changed = [...added, ...updated, ...removed];
    const message = encodeMessage(MessageType.Awareness, (e) =>
      encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed)),
    );
    for (const conn of this.conns.values()) {
      if (conn.ws !== origin) this.send(conn.ws, message);
    }
  };

  private send(ws: WebSocket, message: Uint8Array) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(message, (err) => {
      if (err) ws.terminate();
    });
  }

  // ---------------------------------------------------------------------------
  // Persistencia
  // ---------------------------------------------------------------------------

  private scheduleSave(retry = false) {
    // Seguir escribiendo no debe posponer indefinidamente un reintento.
    if (!retry && this.saveFailures > 0 && this.saveTimer) return;
    const now = Date.now();
    if (!this.dirty) {
      this.dirty = true;
      this.firstDirtyAt = now;
    }
    if (this.saveTimer) clearTimeout(this.saveTimer);
    const waited = now - this.firstDirtyAt;
    const delay = retry
      ? Math.min(60_000, Math.max(100, this.options.saveDebounceMs) * 2 ** (this.saveFailures - 1))
      : Math.max(0, Math.min(this.options.saveDebounceMs, this.options.saveMaxWaitMs - waited));
    this.saveTimer = setTimeout(() => void this.flush(), delay);
  }

  get hasPendingSave() {
    return this.dirty || this.saving !== null;
  }

  /** Guarda el estado actual si hay cambios pendientes. */
  async flush(): Promise<void> {
    while (this.saving) await this.saving;
    if (this.destroyed) return;
    if (this.dirty) await this.saveSnapshot();
    // El último cliente pudo salir durante un fallo de red. Conservamos el
    // documento hasta que un reintento termine o se confirme su eliminación.
    if (this.refs === 0 && !this.hasPendingSave && !this.destroyed) this.onIdle(this);
  }

  private async saveSnapshot(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty = false;

    const batch = this.pendingUpdates;
    this.pendingUpdates = [];

    const supportsIncremental = Boolean(this.persistence.appendUpdate && this.persistence.compact);
    const shouldCompact =
      !supportsIncremental ||
      this.refs === 0 ||
      this.uncompactedCount + batch.length >= Room.COMPACT_AFTER_UPDATES ||
      batch.length === 0;

    if (!shouldCompact && batch.length > 0 && this.persistence.appendUpdate) {
      const mergedDelta = batch.length === 1 ? batch[0] : Y.mergeUpdates(batch);
      this.saving = this.persistence
        .appendUpdate(this.id, mergedDelta)
        .then((updateId) => {
          this.saveFailures = 0;
          if (updateId === null) {
            this.logger.info("El documento ya no existe; cerrando conexiones", { room: this.id });
            this.closeAll(CloseCode.NotFound, "Documento eliminado");
            return;
          }
          this.lastUpdateId = updateId;
          this.uncompactedCount++;
        })
        .catch((err: unknown) => {
          this.pendingUpdates = [...batch, ...this.pendingUpdates];
          this.logger.error("Error guardando update incremental; se reintentará", {
            room: this.id,
            error: err instanceof Error ? err.message : String(err),
          });
          if (!this.destroyed) {
            this.saveFailures++;
            this.scheduleSave(true);
          }
        })
        .finally(() => {
          this.saving = null;
        });

      await this.saving;
      return;
    }

    const encodedState = Y.encodeStateAsUpdate(this.doc);
    this.approxBytes = encodedState.byteLength;

    const snapshot = {
      state: encodedState,
      title: getTitle(this.doc),
      preview: getPreview(this.doc, this.kind),
    };

    const persistPromise = this.persistence.compact
      ? this.persistence.compact(this.id, snapshot, this.lastUpdateId)
      : this.persistence.save(this.id, snapshot);

    this.saving = persistPromise
      .then((exists) => {
        this.saveFailures = 0;
        if (this.persistence.compact) {
          this.uncompactedCount = 0;
        }
        if (!exists) {
          this.logger.info("El documento ya no existe; cerrando conexiones", { room: this.id });
          this.closeAll(CloseCode.NotFound, "Documento eliminado");
        }
      })
      .catch((err: unknown) => {
        this.pendingUpdates = [...batch, ...this.pendingUpdates];
        this.logger.error("Error guardando el documento; se reintentará", {
          room: this.id,
          error: err instanceof Error ? err.message : String(err),
        });
        if (!this.destroyed) {
          this.saveFailures++;
          this.scheduleSave(true);
        }
      })
      .finally(() => {
        this.saving = null;
      });

    await this.saving;
  }

  /** Cierra las conexiones cuyo acceso fue revocado o cuyo rol cambió. */
  applyRoles(roles: Map<string, AuthContext["role"]> | null) {
    for (const conn of this.conns.values()) {
      const current = roles?.get(conn.auth.user.id);
      if (!roles) conn.ws.close(CloseCode.NotFound, "Documento eliminado");
      else if (!current) conn.ws.close(CloseCode.Forbidden, "Acceso revocado");
      else if (current !== conn.auth.role) conn.ws.close(CloseCode.PermissionsChanged, "Permisos cambiados");
    }
  }

  closeAll(code: number, reason: string) {
    for (const conn of this.conns.values()) conn.ws.close(code, reason);
  }

  destroy() {
    this.destroyed = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.awareness.destroy();
    this.doc.destroy();
  }
}

function toUint8Array(data: WebSocket.RawData): Uint8Array {
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}
