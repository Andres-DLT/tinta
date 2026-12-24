"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import * as Y from "yjs";
import * as awarenessProtocol from "y-protocols/awareness";
import { ArrowRight, Eye, FileText, LayoutGrid, Sparkles, Users } from "lucide-react";
import { BoardCanvas } from "@/components/board/board-canvas";
import { DocumentWorkspace, EditorSkeleton } from "@/components/editor/document-editor";
import { Presence } from "@/components/editor/presence";
import { TitleInput } from "@/components/editor/title-input";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, Logo, buttonStyles, cn } from "@/components/ui";
import { toggleDecisionVote, updateBoardMetric, updateBoardTask } from "@/lib/collab/board-schema";
import {
  PROFILE_PALETTE,
  TITLE_FIELD,
  type DocumentKind,
  type DocumentRole,
  type PresenceUser,
} from "@/lib/collab/protocol";
import { seedInitialDoc } from "@/lib/collab/templates";

interface DemoRoomState {
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  providerStub: { awareness: awarenessProtocol.Awareness };
}

interface DemoRooms {
  board: DemoRoomState;
  document: DemoRoomState;
}

const DEMO_ORIGIN = Symbol("demo-bc");
const DEMO_NAMES = ["Laura Méndez", "Ana Torres", "David Morales", "Elena Castro"] as const;
const SSR_DEMO_USER: PresenceUser = {
  id: "demo-user-ssr",
  name: DEMO_NAMES[0],
  color: PROFILE_PALETTE[0],
};

let clientDemoUser: PresenceUser | null = null;
function getClientDemoUser(): PresenceUser {
  if (!clientDemoUser) {
    const idx = Math.floor(Math.random() * DEMO_NAMES.length);
    clientDemoUser = {
      id: `demo-user-${Math.random().toString(36).slice(2, 8)}`,
      name: DEMO_NAMES[idx],
      color: PROFILE_PALETTE[idx % PROFILE_PALETTE.length],
    };
  }
  return clientDemoUser;
}

let clientDemoRooms: DemoRooms | null = null;
function getClientDemoRooms(): DemoRooms {
  if (!clientDemoRooms) {
    clientDemoRooms = {
      board: makeRoomState(),
      document: makeRoomState(),
    };
  }
  return clientDemoRooms;
}

function subscribeNoop() {
  return () => {};
}

function makeRoomState(): DemoRoomState {
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  return { doc, awareness, providerStub: { awareness } };
}

function attachBroadcastSync(
  room: DemoRoomState,
  channelName: string,
  self: PresenceUser,
  seed: { title: string; kind: DocumentKind; templateId: string },
) {
  const { doc, awareness } = room;
  awareness.setLocalStateField("user", { ...self, role: "editor" });

  let receivedRemoteSync = false;
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(channelName) : null;

  const seedTimer = setTimeout(() => {
    if (!receivedRemoteSync && doc.getText(TITLE_FIELD).length === 0) {
      seedInitialDoc(doc, seed);
    }
  }, 80);

  const onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === DEMO_ORIGIN) return;
    bc?.postMessage({ type: "y-update", payload: update });
  };

  const onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin === DEMO_ORIGIN) return;
    const changed = [...added, ...updated, ...removed];
    const encoded = awarenessProtocol.encodeAwarenessUpdate(awareness, changed);
    bc?.postMessage({ type: "awareness", payload: encoded });
  };

  doc.on("update", onDocUpdate);
  awareness.on("update", onAwarenessUpdate);

  if (bc) {
    bc.onmessage = (ev: MessageEvent<{ type: string; payload?: Uint8Array }>) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === "hello") {
        bc.postMessage({ type: "sync-full", payload: Y.encodeStateAsUpdate(doc) });
        const clients = [...awareness.getStates().keys()];
        if (clients.length > 0) {
          bc.postMessage({
            type: "awareness",
            payload: awarenessProtocol.encodeAwarenessUpdate(awareness, clients),
          });
        }
      } else if (msg.type === "sync-full" && msg.payload) {
        if (msg.payload.byteLength > 2) receivedRemoteSync = true;
        Y.applyUpdate(doc, new Uint8Array(msg.payload), DEMO_ORIGIN);
      } else if (msg.type === "y-update" && msg.payload) {
        receivedRemoteSync = true;
        Y.applyUpdate(doc, new Uint8Array(msg.payload), DEMO_ORIGIN);
      } else if (msg.type === "awareness" && msg.payload) {
        awarenessProtocol.applyAwarenessUpdate(
          awareness,
          new Uint8Array(msg.payload),
          DEMO_ORIGIN,
        );
      }
    };
    bc.postMessage({ type: "hello" });
  } else {
    clearTimeout(seedTimer);
    if (doc.getText(TITLE_FIELD).length === 0) {
      seedInitialDoc(doc, seed);
    }
  }

  return () => {
    clearTimeout(seedTimer);
    awarenessProtocol.removeAwarenessStates(awareness, [doc.clientID], "local");
    doc.off("update", onDocUpdate);
    awareness.off("update", onAwarenessUpdate);
    bc?.close();
  };
}

export function DemoWorkspace() {
  const [tab, setTab] = useState<DocumentKind>("board");
  const [role, setRole] = useState<DocumentRole>("editor");
  const [simulatingColleague, setSimulatingColleague] = useState(false);
  const self = useSyncExternalStore(subscribeNoop, getClientDemoUser, () => SSR_DEMO_USER);
  const rooms = useSyncExternalStore(subscribeNoop, getClientDemoRooms, () => null);

  useEffect(() => {
    if (!rooms) return;
    const detachBoard = attachBroadcastSync(rooms.board, "tinta-demo-board-v1", self, {
      title: "Planeación Trimestral · Comité Ejecutivo",
      kind: "board",
      templateId: "project-board",
    });
    const detachDoc = attachBroadcastSync(rooms.document, "tinta-demo-doc-v1", self, {
      title: "Minuta del Comité Directivo",
      kind: "document",
      templateId: "minutes-doc",
    });

    return () => {
      detachBoard();
      detachDoc();
    };
  }, [rooms, self]);

  // Simulador opcional de un colega activo para probar presencia en una sola pestaña.
  useEffect(() => {
    if (!simulatingColleague || !rooms) return;

    const peerDoc = new Y.Doc();
    const peerAwareness = new awarenessProtocol.Awareness(peerDoc);
    const colleague = {
      id: "demo-colleague-carlos",
      name: "Carlos Ruiz (Finanzas)",
      color: "#c2451f",
      role: "editor" as const,
    };

    Y.applyUpdate(peerDoc, Y.encodeStateAsUpdate(rooms.board.doc));

    const forwardToMain = (update: Uint8Array) => {
      Y.applyUpdate(rooms.board.doc, update, "peer-sim");
    };
    peerDoc.on("update", forwardToMain);

    const syncPeerAwareness = (activeItemId: string | null) => {
      peerAwareness.setLocalState({ user: colleague, activeItemId });
      const encoded = awarenessProtocol.encodeAwarenessUpdate(peerAwareness, [peerDoc.clientID]);
      awarenessProtocol.applyAwarenessUpdate(rooms.board.awareness, encoded, "peer-sim");
    };

    let step = 0;
    syncPeerAwareness("met-1");

    const interval = setInterval(() => {
      step = (step + 1) % 4;
      if (step === 1) {
        syncPeerAwareness("met-1");
        updateBoardMetric(peerDoc, "met-1", {
          current: "78%",
          progress: 78,
          note: "Actualizado por Carlos hace un instante",
        });
      } else if (step === 2) {
        syncPeerAwareness("tsk-2");
        updateBoardTask(peerDoc, "tsk-2", { stage: "done", due: "Validado hoy" });
      } else if (step === 3) {
        syncPeerAwareness("dec-1");
        toggleDecisionVote(peerDoc, "dec-1", "opt-1", {
          id: colleague.id,
          name: "Carlos Ruiz",
        });
      } else {
        syncPeerAwareness("summary");
      }
    }, 2400);

    return () => {
      clearInterval(interval);
      peerDoc.off("update", forwardToMain);
      awarenessProtocol.removeAwarenessStates(
        rooms.board.awareness,
        [peerDoc.clientID],
        "peer-sim",
      );
      peerAwareness.destroy();
      peerDoc.destroy();
    };
  }, [simulatingColleague, rooms]);

  if (!rooms) return <EditorSkeleton />;

  const activeRoom = tab === "board" ? rooms.board : rooms.document;

  const switchTab = (next: DocumentKind) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Logo href="/" subtitle="Sala interactiva" />
            <div className="flex rounded-lg border border-line bg-surface-2 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => switchTab("board")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer",
                  tab === "board"
                    ? "bg-surface-elevated text-fg shadow-2xs"
                    : "text-muted hover:text-fg",
                )}
              >
                <LayoutGrid className="size-3.5 text-accent-warm" aria-hidden />
                Panel compartido
              </button>
              <button
                type="button"
                onClick={() => switchTab("document")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer",
                  tab === "document"
                    ? "bg-surface-elevated text-fg shadow-2xs"
                    : "text-muted hover:text-fg",
                )}
              >
                <FileText className="size-3.5 text-brand" aria-hidden />
                Documento
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {tab === "board" && (
              <Button
                type="button"
                variant={simulatingColleague ? "primary" : "secondary"}
                onClick={() => setSimulatingColleague((v) => !v)}
                className="px-2.5 py-1.5 text-xs"
              >
                <Sparkles className="size-3.5" aria-hidden />
                {simulatingColleague ? "Colega activo: Sí" : "Simular colega"}
              </Button>
            )}

            <button
              type="button"
              onClick={() => setRole((r) => (r === "editor" ? "viewer" : "editor"))}
              title="Alternar vista de permisos"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-fg cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden />
              Rol: <strong className="text-fg">{role === "editor" ? "Editor" : "Lector"}</strong>
            </button>

            <Presence awareness={activeRoom.awareness} self={self} />
            <ThemeToggle compact />

            <Link
              href="/login?mode=signup"
              className={cn(buttonStyles.base, buttonStyles.primary, "hidden px-3 py-1.5 text-xs sm:inline-flex")}
            >
              Guardar en mi cuenta
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <div className="no-print border-b border-line bg-brand-soft/45 px-4 py-1.5 text-center text-xs text-fg">
        <Users className="mr-1.5 inline size-3.5 text-brand" aria-hidden />
        <strong>Demostración CRDT sin registro:</strong> abre{" "}
        <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px]">/demo</code> en
        dos pestañas para editar a la vez, o activa «Simular colega».
      </div>

      {tab === "board" ? (
        <main className="flex-1 px-3 py-5 sm:px-6 sm:py-8">
          <div className="mx-auto mb-5 max-w-6xl">
            <TitleInput
              ytext={rooms.board.doc.getText(TITLE_FIELD)}
              readOnly={role === "viewer"}
              placeholder="Panel de demostración"
            />
          </div>
          <BoardCanvas
            doc={rooms.board.doc}
            awareness={rooms.board.awareness}
            user={self}
            editable={role !== "viewer"}
          />
        </main>
      ) : (
        <DocumentWorkspace
          documentId="00000000-0000-4000-8000-000000000000"
          role={role}
          linkAccess="edit"
          user={self}
          doc={rooms.document.doc}
          provider={rooms.document.providerStub}
          awareness={rooms.document.awareness}
          status="connected"
          synced
          isDemo
        />
      )}
    </div>
  );
}
