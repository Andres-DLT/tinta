import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as Y from "yjs";
import {
  addBoardDecision,
  addBoardMetric,
  addBoardResource,
  addBoardTask,
  boardToMarkdown,
  readBoardData,
  setBoardStageLabel,
  toggleDecisionVote,
  updateBoardMetric,
  updateBoardTask,
} from "../src/lib/collab/board-schema";
import {
  encodeAuthProtocols,
  extractTokenFromProtocols,
  sanitizeLinkUrl,
} from "../src/lib/collab/protocol";
import { boardToCsv, boardToExcelXml } from "../src/lib/collab/board-export";
import { seedInitialDoc } from "../src/lib/collab/templates";

describe("paneles colaborativos (CRDT Yjs)", () => {
  it("fusiona cambios concurrentes de indicadores, actividades y votaciones entre dos clientes", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    seedInitialDoc(docA, {
      title: "Comité Trimestral",
      kind: "board",
      templateId: "project-board",
    });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Ediciones concurrentes sin sincronizar todavía
    updateBoardMetric(docA, "met-1", { current: "82%", progress: 82 });
    updateBoardTask(docB, "tsk-2", { stage: "done", owner: "Laura" });
    updateBoardTask(docA, "tsk-3", { stage: "review" });
    setBoardStageLabel(docA, "review", "Visto bueno");

    toggleDecisionVote(docA, "dec-1", "opt-1", { id: "u1", name: "Laura" });
    toggleDecisionVote(docB, "dec-1", "opt-2", { id: "u2", name: "Carlos" });

    // Intercambio bidireccional de updates CRDT
    const updateA = Y.encodeStateAsUpdate(docA);
    const updateB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, updateB);
    Y.applyUpdate(docB, updateA);

    const stateA = readBoardData(docA);
    const stateB = readBoardData(docB);
    assert.deepEqual(stateA, stateB);
    assert.equal(stateA.metrics.find((m) => m.id === "met-1")?.progress, 82);
    assert.equal(stateA.tasks.find((t) => t.id === "tsk-2")?.stage, "done");
    assert.equal(stateA.stageLabels.review, "Visto bueno");

    const dec = stateA.decisions[0];
    assert.equal(dec.options[0].votes.length, 1);
    assert.equal(dec.options[1].votes.length, 1);

    // Cambiar de voto mueve el voto único de la persona a la otra opción
    toggleDecisionVote(docA, "dec-1", "opt-2", { id: "u1", name: "Laura" });
    const afterVoteSwitch = readBoardData(docA).decisions[0];
    assert.equal(afterVoteSwitch.options[0].votes.length, 0);
    assert.equal(afterVoteSwitch.options[1].votes.length, 2);

    const md = boardToMarkdown("Comité Trimestral", readBoardData(docA));
    assert.match(md, /# Comité Trimestral/);
    assert.match(md, /82%/);
    assert.match(md, /Visto bueno/);

    docA.destroy();
    docB.destroy();
  });

  it("valida protocolos seguros en enlaces y subprotocolos WebSocket", () => {
    assert.equal(sanitizeLinkUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeLinkUrl("data:text/html,hola"), null);
    assert.equal(sanitizeLinkUrl("//malicioso.com"), null);
    assert.equal(sanitizeLinkUrl("/docs/123"), "/docs/123");
    assert.equal(sanitizeLinkUrl("https://empresa.com/recurso"), "https://empresa.com/recurso");

    const doc = new Y.Doc();
    assert.equal(addBoardResource(doc, { label: "XSS", url: "javascript:void(0)" }), null);
    const okId = addBoardResource(doc, { label: "Minuta", url: "/docs/abc" });
    assert.ok(okId);
    addBoardMetric(doc, { label: "KPI" });
    addBoardTask(doc, { title: "Tarea" });
    addBoardDecision(doc, { question: "Acuerdo" });
    assert.equal(readBoardData(doc).links.length, 1);
    doc.destroy();

    const token = "user:alice.jwt_token-123";
    const protocols = encodeAuthProtocols(token);
    assert.equal(extractTokenFromProtocols(protocols.join(", ")), token);
  });

  it("exporta paneles a CSV (UTF-8 BOM y seguro ante fórmulas) y Excel XML multihoja", () => {
    const doc = new Y.Doc();
    seedInitialDoc(doc, {
      title: "Cierre <Q4>",
      kind: "board",
      templateId: "project-board",
    });
    addBoardTask(doc, { title: "=CMD|' /C calc'!A0", stage: "pending", owner: "Finanzas" });

    const data = readBoardData(doc);
    const csv = boardToCsv("Cierre <Q4>", data);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.match(csv, /'=CMD\|/);

    const xls = boardToExcelXml("Cierre <Q4>", data);
    assert.match(xls, /ss:Name="Indicadores"/);
    assert.match(xls, /ss:Name="Actividades"/);
    assert.match(xls, /ss:Name="Decisiones"/);
    assert.match(xls, /ss:Name="Recursos"/);
    assert.match(xls, /Cierre &lt;Q4&gt;/);
    doc.destroy();
  });
});
