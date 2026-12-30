import http from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import {
  COLLAB_SUBPROTOCOL,
  CloseCode,
  extractTokenFromProtocols,
  isUuid,
} from "../src/lib/collab/protocol";
import { Room, type RoomOptions } from "./room";
import {
  CollabError,
  type AuthContext,
  type Authorize,
  type GetRoles,
  type Logger,
  type Persistence,
} from "./types";

export interface CollabServerOptions {
  authorize: Authorize;
  persistence: Persistence;
  /** Si se indica, se revalidan los permisos de las conexiones abiertas. */
  getRoles?: GetRoles;
  permissionsCheckIntervalMs?: number;
  logger?: Logger;
  /** Orígenes permitidos (p. ej. https://notas.ejemplo.com). Vacío = cualquiera. */
  allowedOrigins?: string[];
  heartbeatIntervalMs?: number;
  maxPayloadBytes?: number;
  maxConnectionsPerRoom?: number;
  maxConnectionsPerUserPerRoom?: number;
  room?: Partial<RoomOptions>;
}

export const consoleLogger: Logger = {
  info: (message, meta) => console.log(`[collab] ${message}`, meta ?? ""),
  warn: (message, meta) => console.warn(`[collab] ${message}`, meta ?? ""),
  error: (message, meta) => console.error(`[collab] ${message}`, meta ?? ""),
};

/**
 * Servidor WebSocket de colaboración en tiempo real basado en Yjs.
 *
 * URL de conexión:  ws(s)://host/<documentId>
 * Autenticación:    subprotocolo `Sec-WebSocket-Protocol` (`tinta-v1, tinta-auth.<b64>`)
 *                   con respaldo compatible en `?token=<access_token>`.
 *
 * Cada documento o panel abierto vive en memoria como una `Room`. Las
 * actualizaciones CRDT se reenvían al instante y se persisten con debounce.
 */
export function createCollabServer(options: CollabServerOptions) {
  const logger = options.logger ?? consoleLogger;
  const roomOptions: RoomOptions = {
    saveDebounceMs: options.room?.saveDebounceMs ?? 1500,
    saveMaxWaitMs: options.room?.saveMaxWaitMs ?? 10_000,
    maxDocBytes: options.room?.maxDocBytes ?? 2 * 1024 * 1024,
    maxMessagesPerSecond: options.room?.maxMessagesPerSecond ?? 240,
  };
  const maxConnectionsPerRoom = options.maxConnectionsPerRoom ?? 60;
  const maxConnectionsPerUserPerRoom = options.maxConnectionsPerUserPerRoom ?? 12;
  const allowedOrigins = new Set(options.allowedOrigins?.filter(Boolean) ?? []);

  /** Salas cargándose o cargadas (promesa compartida por conexiones simultáneas). */
  const rooms = new Map<string, Promise<Room>>();
  /** Salas ya cargadas, para comprobaciones síncronas. */
  const loadedRooms = new Map<string, Room>();
  const alive = new WeakMap<WebSocket, boolean>();
  let closing = false;

  const wss = new WebSocketServer({
    noServer: true,
    // 1 MB por mensaje: suficiente para texto rico y paneles, protege instancias de 512 MB RAM.
    maxPayload: options.maxPayloadBytes ?? 1 * 1024 * 1024,
    handleProtocols: (protocols) => (protocols.has(COLLAB_SUBPROTOCOL) ? COLLAB_SUBPROTOCOL : false),
  });

  const httpServer = http.createServer((req, res) => {
    if ((req.method === "GET" || req.method === "HEAD") && req.url === "/health") {
      // CORS abierto: la web lo llama para "despertar" el servidor en hostings
      // gratuitos que se duermen. No expone datos sensibles.
      const revision = process.env.RENDER_GIT_COMMIT;
      if (revision && /^[a-f0-9]{40}$/i.test(revision)) res.setHeader("X-Deploy-Commit", revision);
      res.writeHead(200, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
      });
      res.end(
        JSON.stringify({
          status: "ok",
          rooms: loadedRooms.size,
          connections: wss.clients.size,
          revision: process.env.RENDER_GIT_COMMIT?.slice(0, 8),
        }),
      );
      return;
    }
    res.writeHead(426, { "content-type": "text/plain; charset=utf-8" });
    res.end("Este servidor solo acepta conexiones WebSocket.\n");
  });

  // ---------------------------------------------------------------------------
  // Ciclo de vida de las salas
  // ---------------------------------------------------------------------------

  async function loadRoom(documentId: string): Promise<Room> {
    const loaded = await options.persistence.load(documentId);
    if (!loaded) throw new CollabError(CloseCode.NotFound, "Documento no encontrado");
    logger.info("Documento cargado", { room: documentId, kind: loaded.kind ?? "document" });
    const room = new Room(documentId, loaded, options.persistence, logger, roomOptions, unloadRoom);
    loadedRooms.set(documentId, room);
    return room;
  }

  async function acquireRoom(documentId: string): Promise<Room> {
    let entry = rooms.get(documentId);
    if (!entry) {
      const created = loadRoom(documentId);
      entry = created;
      rooms.set(documentId, created);
      created.catch(() => {
        if (rooms.get(documentId) === created) rooms.delete(documentId);
      });
    }
    const room = await entry;
    // Pudo destruirse mientras esperábamos: lo volvemos a cargar.
    if (room.destroyed) return acquireRoom(documentId);
    room.refs++;
    return room;
  }

  function releaseRoom(room: Room) {
    room.refs--;
    if (room.refs === 0) void room.flush();
  }

  // Solo se llama cuando ya no hay clientes ni guardados pendientes.
  function unloadRoom(room: Room) {
    if (loadedRooms.get(room.id) === room) {
      loadedRooms.delete(room.id);
      rooms.delete(room.id);
    }
    room.destroy();
    logger.info("Documento descargado de memoria", { room: room.id });
  }

  // ---------------------------------------------------------------------------
  // Conexiones
  // ---------------------------------------------------------------------------

  function checkOrigin(req: http.IncomingMessage) {
    if (allowedOrigins.size === 0) return;
    const origin = req.headers.origin;
    if (!origin || !allowedOrigins.has(origin)) {
      throw new CollabError(CloseCode.Forbidden, "Origen no permitido");
    }
  }

  async function handleUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on("error", () => socket.destroy());

    const url = new URL(req.url ?? "/", "http://localhost");
    const documentId = decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g, ""));
    const token =
      extractTokenFromProtocols(req.headers["sec-websocket-protocol"]) ??
      url.searchParams.get("token");

    let auth: AuthContext | null = null;
    let room: Room | null = null;
    let failure: { code: number; reason: string } | null = null;

    try {
      if (closing) throw new CollabError(CloseCode.ServerRestart, "Servidor reiniciándose");
      checkOrigin(req);
      if (!isUuid(documentId)) throw new CollabError(CloseCode.NotFound, "Documento no válido");
      auth = await options.authorize(token, documentId);
      room = await acquireRoom(documentId);

      if (
        room.connectionCount >= maxConnectionsPerRoom ||
        room.countUserConnections(auth.user.id) >= maxConnectionsPerUserPerRoom
      ) {
        releaseRoom(room);
        room = null;
        throw new CollabError(
          CloseCode.TooManyConnections,
          "Se alcanzó el límite de conexiones activas en este documento",
        );
      }
    } catch (err) {
      if (err instanceof CollabError) {
        failure = { code: err.code, reason: err.message };
      } else {
        logger.error("Error al abrir la conexión", {
          room: documentId,
          error: err instanceof Error ? err.message : String(err),
        });
        // 1011 = error interno: el cliente reintentará con backoff.
        failure = { code: 1011, reason: "Error interno" };
      }
    }

    // El cliente pudo irse mientras autorizábamos.
    if (!socket.readable || !socket.writable) {
      socket.destroy();
      if (room) void releaseRoom(room);
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      if (failure || !room || !auth) {
        // Completamos el handshake para poder comunicar el motivo con un close code.
        ws.close(failure?.code ?? 1011, failure?.reason ?? "Error interno");
        return;
      }
      const acquired = room;
      alive.set(ws, true);
      ws.on("pong", () => alive.set(ws, true));
      acquired.addConnection(ws, auth, () => void releaseRoom(acquired));
      logger.info("Cliente conectado", {
        room: acquired.id,
        user: auth.user.id,
        role: auth.role,
        connections: acquired.connectionCount,
      });
    });
  }

  httpServer.on("upgrade", (req, socket, head) => {
    void handleUpgrade(req, socket, head);
  });

  // Ping periódico para detectar y cerrar conexiones muertas.
  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (alive.get(ws) === false) {
        ws.terminate();
        return;
      }
      alive.set(ws, false);
      ws.ping();
    });
  }, options.heartbeatIntervalMs ?? 30_000);
  heartbeat.unref();

  const getRoles = options.getRoles;

  async function revalidateRoom(documentId: string) {
    if (!getRoles) return;
    const room = loadedRooms.get(documentId);
    if (!room || room.connectionCount === 0) return;
    try {
      const roles = await getRoles(room.id);
      room.applyRoles(roles);
    } catch (err: unknown) {
      logger.warn("No se pudieron revalidar los permisos", {
        room: room.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Revalida permisos periódicamente como red de seguridad además de Realtime.
  const permissionsCheck = getRoles
    ? setInterval(() => {
        for (const room of loadedRooms.values()) {
          if (room.connectionCount === 0) continue;
          void revalidateRoom(room.id);
        }
      }, options.permissionsCheckIntervalMs ?? 30_000)
    : null;
  permissionsCheck?.unref();

  return {
    httpServer,

    listen(port: number, host?: string) {
      return new Promise<number>((resolve, reject) => {
        httpServer.once("error", reject);
        httpServer.listen(port, host, () => {
          const address = httpServer.address();
          resolve(typeof address === "object" && address ? address.port : port);
        });
      });
    },

    /** Revalida inmediatamente los permisos de una sala si está abierta en memoria. */
    revalidateRoom,

    /** Descarta la sala en memoria y pide a los clientes recargar (p. ej. tras restaurar una versión). */
    reloadRoom(documentId: string) {
      const room = loadedRooms.get(documentId);
      if (!room) return;
      loadedRooms.delete(documentId);
      rooms.delete(documentId);
      room.closeAll(CloseCode.PermissionsChanged, "Versión restaurada");
      room.destroy();
    },

    /** Número de documentos cargados en memoria. */
    get roomCount() {
      return loadedRooms.size;
    },

    /** Sala cargada en memoria (útil para tests y métricas). */
    getRoom(documentId: string) {
      return loadedRooms.get(documentId);
    },

    /** Cierre ordenado: guarda todo y desconecta (los clientes reintentarán). */
    async close() {
      closing = true;
      clearInterval(heartbeat);
      if (permissionsCheck) clearInterval(permissionsCheck);
      await Promise.allSettled(rooms.values());
      const open = [...loadedRooms.values()];
      await Promise.allSettled(open.map((room) => room.flush()));
      for (const room of open) room.closeAll(CloseCode.ServerRestart, "Servidor reiniciándose");
      // Damos un momento para que lleguen los frames de cierre antes de cortar.
      const deadline = Date.now() + 1000;
      while (wss.clients.size > 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      wss.clients.forEach((ws) => ws.terminate());
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      // Último intento, incluso si falló el guardado previo al cierre.
      await Promise.allSettled(open.map((room) => room.flush()));
      for (const room of open) {
        if (room.destroyed) continue;
        if (room.hasPendingSave) logger.error("Cierre con cambios sin guardar", { room: room.id });
        room.destroy();
      }
      rooms.clear();
      loadedRooms.clear();
    },
  };
}

export type CollabServer = ReturnType<typeof createCollabServer>;
