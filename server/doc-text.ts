import * as Y from "yjs";
import { readBoardData } from "../src/lib/collab/board-schema";
import {
  BOARD_DECISIONS_FIELD,
  BOARD_METRICS_FIELD,
  BOARD_SUMMARY_FIELD,
  BOARD_TASKS_FIELD,
  CONTENT_FIELD,
  MAX_PREVIEW_LENGTH,
  MAX_TITLE_LENGTH,
  TITLE_FIELD,
  type DocumentKind,
} from "../src/lib/collab/protocol";

/** Convierte un fragmento Yjs (estructura ProseMirror) a texto plano. */
function xmlToText(node: Y.XmlFragment | Y.XmlElement): string {
  const parts: string[] = [];
  node.forEach((child) => {
    if (child instanceof Y.XmlText) {
      const delta = child.toDelta() as Array<{ insert: unknown }>;
      parts.push(
        delta.map((op) => (typeof op.insert === "string" ? op.insert : "")).join(""),
      );
    } else if (child instanceof Y.XmlElement) {
      // Cada elemento de bloque (párrafo, título, item de lista…) en su línea.
      parts.push(xmlToText(child));
    }
  });
  return parts.filter(Boolean).join("\n");
}

export function getTitle(doc: Y.Doc): string {
  return doc.getText(TITLE_FIELD).toString().trim().slice(0, MAX_TITLE_LENGTH);
}

export function getPlainText(doc: Y.Doc): string {
  return xmlToText(doc.getXmlFragment(CONTENT_FIELD));
}

function hasBoardContent(doc: Y.Doc): boolean {
  return (
    doc.getText(BOARD_SUMMARY_FIELD).length > 0 ||
    doc.getArray(BOARD_METRICS_FIELD).length > 0 ||
    doc.getArray(BOARD_TASKS_FIELD).length > 0 ||
    doc.getArray(BOARD_DECISIONS_FIELD).length > 0
  );
}

function getBoardPreview(doc: Y.Doc): string {
  const data = readBoardData(doc);
  const stats: string[] = [];

  if (data.metrics.length > 0) {
    stats.push(`${data.metrics.length} ${data.metrics.length === 1 ? "indicador" : "indicadores"}`);
  }
  if (data.tasks.length > 0) {
    const done = data.tasks.filter((t) => t.stage === "done").length;
    stats.push(`${done}/${data.tasks.length} actividades listas`);
  }
  if (data.decisions.length > 0) {
    stats.push(`${data.decisions.length} ${data.decisions.length === 1 ? "decisión" : "decisiones"}`);
  }

  const summary = data.summary.replace(/\s+/g, " ").trim();
  const combined = [stats.join(" · "), summary].filter(Boolean).join(" — ");
  if (combined) return combined.slice(0, MAX_PREVIEW_LENGTH);

  const firstTitles = data.tasks
    .map((t) => t.title.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ");
  return firstTitles.slice(0, MAX_PREVIEW_LENGTH);
}

/** Texto corto para la lista de documentos y paneles. */
export function getPreview(doc: Y.Doc, kind?: DocumentKind): string {
  if (kind === "board" || (kind === undefined && hasBoardContent(doc) && getPlainText(doc).trim() === "")) {
    return getBoardPreview(doc);
  }
  return getPlainText(doc).replace(/\s+/g, " ").trim().slice(0, MAX_PREVIEW_LENGTH);
}
