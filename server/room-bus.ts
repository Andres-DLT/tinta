/**
 * Abstracción mínima de bus pub/sub para escalado horizontal del servidor WebSocket.
 *
 * En una sola instancia (plan gratuito) usa un bus local sin dependencias externas.
 * Para múltiples instancias detrás de un balanceador, puede sustituirse por Redis
 * (`y-redis` o pub/sub con `REDIS_URL`) enviando los updates binarios por `documentId`.
 */
export interface RoomEventBus {
  publish(documentId: string, payload: Uint8Array): void;
  subscribe(documentId: string, listener: (payload: Uint8Array) => void): () => void;
  close(): Promise<void>;
}

export function createLocalRoomBus(): RoomEventBus {
  const channels = new Map<string, Set<(payload: Uint8Array) => void>>();

  return {
    publish(documentId, payload) {
      const listeners = channels.get(documentId);
      if (!listeners) return;
      for (const listener of listeners) listener(payload);
    },
    subscribe(documentId, listener) {
      let listeners = channels.get(documentId);
      if (!listeners) {
        listeners = new Set();
        channels.set(documentId, listeners);
      }
      listeners.add(listener);
      return () => {
        const current = channels.get(documentId);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) channels.delete(documentId);
      };
    },
    async close() {
      channels.clear();
    },
  };
}
