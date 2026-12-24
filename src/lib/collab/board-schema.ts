import * as Y from "yjs";
import {
  BOARD_DECISIONS_FIELD,
  BOARD_LINKS_FIELD,
  BOARD_META_FIELD,
  BOARD_METRICS_FIELD,
  BOARD_SUMMARY_FIELD,
  BOARD_TASKS_FIELD,
  sanitizeLinkUrl,
} from "./protocol";

export type MetricStatus = "on_track" | "at_risk" | "completed";
export type TaskStage = "pending" | "in_progress" | "review" | "done";
export type TaskPriority = "high" | "medium" | "low";
export type DecisionStatus = "open" | "approved" | "deferred";

export const TASK_STAGES: readonly TaskStage[] = ["pending", "in_progress", "review", "done"];

export const DEFAULT_STAGE_LABELS: Record<TaskStage, string> = {
  pending: "Pendiente",
  in_progress: "En proceso",
  review: "En revisión",
  done: "Completado",
};

export const METRIC_STATUS_LABELS: Record<MetricStatus, string> = {
  on_track: "En curso",
  at_risk: "Requiere atención",
  completed: "Completado",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "Alta",
  medium: "Media",
  low: "Baja",
};

export const DECISION_STATUS_LABELS: Record<DecisionStatus, string> = {
  open: "Votación abierta",
  approved: "Acordado",
  deferred: "Aplazado",
};

export interface BoardMetric {
  id: string;
  label: string;
  current: string;
  target: string;
  progress: number;
  status: MetricStatus;
  note: string;
}

export interface BoardTask {
  id: string;
  title: string;
  stage: TaskStage;
  priority: TaskPriority;
  owner: string;
  due: string;
  area: string;
}

export interface BoardDecisionOption {
  id: string;
  label: string;
  votes: Array<{ userId: string; userName: string }>;
}

export interface BoardDecision {
  id: string;
  question: string;
  status: DecisionStatus;
  options: BoardDecisionOption[];
}

export interface BoardResource {
  id: string;
  label: string;
  url: string;
  note: string;
}

export interface BoardData {
  summary: string;
  stageLabels: Record<TaskStage, string>;
  metrics: BoardMetric[];
  tasks: BoardTask[];
  decisions: BoardDecision[];
  links: BoardResource[];
}

export function createItemId(prefix = "item"): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function clampProgress(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function asMetricStatus(value: unknown): MetricStatus {
  return value === "at_risk" || value === "completed" ? value : "on_track";
}

function asTaskStage(value: unknown): TaskStage {
  return value === "in_progress" || value === "review" || value === "done" ? value : "pending";
}

function asTaskPriority(value: unknown): TaskPriority {
  return value === "high" || value === "low" ? value : "medium";
}

function asDecisionStatus(value: unknown): DecisionStatus {
  return value === "approved" || value === "deferred" ? value : "open";
}

/** Lee una instantánea tipada del panel colaborativo desde un Y.Doc. */
export function readBoardData(doc: Y.Doc): BoardData {
  const summary = doc.getText(BOARD_SUMMARY_FIELD).toString();
  const metaMap = doc.getMap<unknown>(BOARD_META_FIELD);

  const stageLabels: Record<TaskStage, string> = {
    pending: asString(metaMap.get("stage_pending"), DEFAULT_STAGE_LABELS.pending).trim() || DEFAULT_STAGE_LABELS.pending,
    in_progress:
      asString(metaMap.get("stage_in_progress"), DEFAULT_STAGE_LABELS.in_progress).trim() ||
      DEFAULT_STAGE_LABELS.in_progress,
    review: asString(metaMap.get("stage_review"), DEFAULT_STAGE_LABELS.review).trim() || DEFAULT_STAGE_LABELS.review,
    done: asString(metaMap.get("stage_done"), DEFAULT_STAGE_LABELS.done).trim() || DEFAULT_STAGE_LABELS.done,
  };

  const metrics: BoardMetric[] = [];
  doc.getArray<Y.Map<unknown>>(BOARD_METRICS_FIELD).forEach((item) => {
    if (!(item instanceof Y.Map)) return;
    metrics.push({
      id: asString(item.get("id")),
      label: asString(item.get("label")),
      current: asString(item.get("current")),
      target: asString(item.get("target")),
      progress: clampProgress(item.get("progress")),
      status: asMetricStatus(item.get("status")),
      note: asString(item.get("note")),
    });
  });

  const tasks: BoardTask[] = [];
  doc.getArray<Y.Map<unknown>>(BOARD_TASKS_FIELD).forEach((item) => {
    if (!(item instanceof Y.Map)) return;
    tasks.push({
      id: asString(item.get("id")),
      title: asString(item.get("title")),
      stage: asTaskStage(item.get("stage")),
      priority: asTaskPriority(item.get("priority")),
      owner: asString(item.get("owner")),
      due: asString(item.get("due")),
      area: asString(item.get("area")),
    });
  });

  const decisions: BoardDecision[] = [];
  doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD).forEach((item) => {
    if (!(item instanceof Y.Map)) return;
    const optionsArr = item.get("options");
    const options: BoardDecisionOption[] = [];
    if (optionsArr instanceof Y.Array) {
      optionsArr.forEach((opt) => {
        if (!(opt instanceof Y.Map)) return;
        const votesMap = opt.get("votes");
        const votes: Array<{ userId: string; userName: string }> = [];
        if (votesMap instanceof Y.Map) {
          votesMap.forEach((userName, userId) => {
            if (typeof userName === "string" && userName) {
              votes.push({ userId, userName });
            }
          });
        }
        votes.sort((a, b) => a.userName.localeCompare(b.userName));
        options.push({
          id: asString(opt.get("id")),
          label: asString(opt.get("label")),
          votes,
        });
      });
    }
    decisions.push({
      id: asString(item.get("id")),
      question: asString(item.get("question")),
      status: asDecisionStatus(item.get("status")),
      options,
    });
  });

  const links: BoardResource[] = [];
  doc.getArray<Y.Map<unknown>>(BOARD_LINKS_FIELD).forEach((item) => {
    if (!(item instanceof Y.Map)) return;
    links.push({
      id: asString(item.get("id")),
      label: asString(item.get("label")),
      url: asString(item.get("url")),
      note: asString(item.get("note")),
    });
  });

  return { summary, stageLabels, metrics, tasks, decisions, links };
}

function findMapIndex(array: Y.Array<Y.Map<unknown>>, id: string): number {
  for (let i = 0; i < array.length; i++) {
    const entry = array.get(i);
    if (entry instanceof Y.Map && entry.get("id") === id) return i;
  }
  return -1;
}

export function setBoardStageLabel(doc: Y.Doc, stage: TaskStage, label: string) {
  doc.transact(() => {
    doc.getMap<unknown>(BOARD_META_FIELD).set(`stage_${stage}`, label.trim().slice(0, 40));
  });
}

export function addBoardMetric(doc: Y.Doc, partial?: Partial<Omit<BoardMetric, "id">> & { id?: string }): string {
  const id = partial?.id ?? createItemId("met");
  doc.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("id", id);
    map.set("label", (partial?.label ?? "Nuevo indicador").slice(0, 80));
    map.set("current", (partial?.current ?? "0").slice(0, 40));
    map.set("target", (partial?.target ?? "100%").slice(0, 40));
    map.set("progress", clampProgress(partial?.progress ?? 0));
    map.set("status", asMetricStatus(partial?.status));
    map.set("note", (partial?.note ?? "").slice(0, 140));
    doc.getArray<Y.Map<unknown>>(BOARD_METRICS_FIELD).push([map]);
  });
  return id;
}

export function updateBoardMetric(doc: Y.Doc, id: string, patch: Partial<Omit<BoardMetric, "id">>) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_METRICS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx === -1) return;
  const map = arr.get(idx);
  doc.transact(() => {
    if (patch.label !== undefined) map.set("label", patch.label.slice(0, 80));
    if (patch.current !== undefined) map.set("current", patch.current.slice(0, 40));
    if (patch.target !== undefined) map.set("target", patch.target.slice(0, 40));
    if (patch.progress !== undefined) map.set("progress", clampProgress(patch.progress));
    if (patch.status !== undefined) map.set("status", asMetricStatus(patch.status));
    if (patch.note !== undefined) map.set("note", patch.note.slice(0, 140));
  });
}

export function removeBoardMetric(doc: Y.Doc, id: string) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_METRICS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx !== -1) arr.delete(idx, 1);
}

export function addBoardTask(doc: Y.Doc, partial?: Partial<Omit<BoardTask, "id">> & { id?: string }): string {
  const id = partial?.id ?? createItemId("tsk");
  doc.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("id", id);
    map.set("title", (partial?.title ?? "Nueva actividad").slice(0, 160));
    map.set("stage", asTaskStage(partial?.stage));
    map.set("priority", asTaskPriority(partial?.priority));
    map.set("owner", (partial?.owner ?? "").slice(0, 60));
    map.set("due", (partial?.due ?? "").slice(0, 30));
    map.set("area", (partial?.area ?? "").slice(0, 40));
    doc.getArray<Y.Map<unknown>>(BOARD_TASKS_FIELD).push([map]);
  });
  return id;
}

export function updateBoardTask(doc: Y.Doc, id: string, patch: Partial<Omit<BoardTask, "id">>) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_TASKS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx === -1) return;
  const map = arr.get(idx);
  doc.transact(() => {
    if (patch.title !== undefined) map.set("title", patch.title.slice(0, 160));
    if (patch.stage !== undefined) map.set("stage", asTaskStage(patch.stage));
    if (patch.priority !== undefined) map.set("priority", asTaskPriority(patch.priority));
    if (patch.owner !== undefined) map.set("owner", patch.owner.slice(0, 60));
    if (patch.due !== undefined) map.set("due", patch.due.slice(0, 30));
    if (patch.area !== undefined) map.set("area", patch.area.slice(0, 40));
  });
}

export function removeBoardTask(doc: Y.Doc, id: string) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_TASKS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx !== -1) arr.delete(idx, 1);
}

export function addBoardDecision(
  doc: Y.Doc,
  input?: {
    id?: string;
    question?: string;
    status?: DecisionStatus;
    options?: Array<{ id?: string; label: string }>;
  },
): string {
  const id = input?.id ?? createItemId("dec");
  const initialOptions =
    input?.options && input.options.length > 0
      ? input.options
      : [{ label: "Aprobar propuesta" }, { label: "Revisar alternativas" }];

  doc.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("id", id);
    map.set("question", (input?.question ?? "Nueva consulta o acuerdo del equipo").slice(0, 200));
    map.set("status", asDecisionStatus(input?.status));
    const optionsArr = new Y.Array<Y.Map<unknown>>();
    for (const opt of initialOptions) {
      const optMap = new Y.Map<unknown>();
      optMap.set("id", opt.id ?? createItemId("opt"));
      optMap.set("label", opt.label.slice(0, 100));
      optMap.set("votes", new Y.Map<string>());
      optionsArr.push([optMap]);
    }
    map.set("options", optionsArr);
    doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD).push([map]);
  });
  return id;
}

export function updateBoardDecision(
  doc: Y.Doc,
  id: string,
  patch: { question?: string; status?: DecisionStatus },
) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx === -1) return;
  const map = arr.get(idx);
  doc.transact(() => {
    if (patch.question !== undefined) map.set("question", patch.question.slice(0, 200));
    if (patch.status !== undefined) map.set("status", asDecisionStatus(patch.status));
  });
}

export function addBoardDecisionOption(doc: Y.Doc, decisionId: string, label: string) {
  const trimmed = label.trim().slice(0, 100);
  if (!trimmed) return;
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD);
  const idx = findMapIndex(arr, decisionId);
  if (idx === -1) return;
  const optionsArr = arr.get(idx).get("options");
  if (!(optionsArr instanceof Y.Array)) return;
  doc.transact(() => {
    const optMap = new Y.Map<unknown>();
    optMap.set("id", createItemId("opt"));
    optMap.set("label", trimmed);
    optMap.set("votes", new Y.Map<string>());
    optionsArr.push([optMap]);
  });
}

export function toggleDecisionVote(
  doc: Y.Doc,
  decisionId: string,
  optionId: string,
  user: { id: string; name: string },
) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD);
  const idx = findMapIndex(arr, decisionId);
  if (idx === -1) return;
  const decision = arr.get(idx);
  const optionsArr = decision.get("options");
  if (!(optionsArr instanceof Y.Array)) return;

  doc.transact(() => {
    for (let i = 0; i < optionsArr.length; i++) {
      const opt = optionsArr.get(i);
      if (!(opt instanceof Y.Map)) continue;
      let votes = opt.get("votes");
      if (!(votes instanceof Y.Map)) {
        votes = new Y.Map<string>();
        opt.set("votes", votes);
      }
      if (opt.get("id") === optionId) {
        if (votes.has(user.id)) votes.delete(user.id);
        else votes.set(user.id, user.name);
      } else if (votes.has(user.id)) {
        // Un voto activo por persona en cada decisión.
        votes.delete(user.id);
      }
    }
  });
}

export function removeBoardDecision(doc: Y.Doc, id: string) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_DECISIONS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx !== -1) arr.delete(idx, 1);
}

export function addBoardResource(
  doc: Y.Doc,
  input: { id?: string; label: string; url: string; note?: string },
): string | null {
  const safeUrl = sanitizeLinkUrl(input.url);
  if (!safeUrl) return null;
  const id = input.id ?? createItemId("lnk");
  doc.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("id", id);
    map.set("label", (input.label.trim() || safeUrl).slice(0, 100));
    map.set("url", safeUrl);
    map.set("note", (input.note ?? "").trim().slice(0, 120));
    doc.getArray<Y.Map<unknown>>(BOARD_LINKS_FIELD).push([map]);
  });
  return id;
}

export function removeBoardResource(doc: Y.Doc, id: string) {
  const arr = doc.getArray<Y.Map<unknown>>(BOARD_LINKS_FIELD);
  const idx = findMapIndex(arr, id);
  if (idx !== -1) arr.delete(idx, 1);
}

/** Exporta un panel colaborativo completo a Markdown limpio para informes o respaldo. */
export function boardToMarkdown(title: string, data: BoardData): string {
  const lines: string[] = [`# ${title.trim() || "Panel sin título"}`, ""];

  if (data.summary.trim()) {
    lines.push("## Avisos y acuerdos clave", "", data.summary.trim(), "");
  }

  if (data.metrics.length > 0) {
    lines.push("## Indicadores y metas", "");
    lines.push("| Indicador | Actual | Meta | Avance | Estado | Nota |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const m of data.metrics) {
      lines.push(
        `| ${m.label} | ${m.current} | ${m.target} | ${m.progress}% | ${METRIC_STATUS_LABELS[m.status]} | ${m.note} |`,
      );
    }
    lines.push("");
  }

  if (data.tasks.length > 0) {
    lines.push("## Seguimiento de actividades", "");
    lines.push("| Actividad | Etapa | Prioridad | Responsable | Fecha | Área |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const t of data.tasks) {
      lines.push(
        `| ${t.title} | ${data.stageLabels[t.stage]} | ${PRIORITY_LABELS[t.priority]} | ${t.owner || "—"} | ${t.due || "—"} | ${t.area || "—"} |`,
      );
    }
    lines.push("");
  }

  if (data.decisions.length > 0) {
    lines.push("## Decisiones y votaciones", "");
    for (const d of data.decisions) {
      lines.push(`### ${d.question} (${DECISION_STATUS_LABELS[d.status]})`);
      for (const opt of d.options) {
        const voters = opt.votes.length ? ` — ${opt.votes.map((v) => v.userName).join(", ")}` : "";
        lines.push(`- **${opt.label}**: ${opt.votes.length} votos${voters}`);
      }
      lines.push("");
    }
  }

  if (data.links.length > 0) {
    lines.push("## Documentos y recursos vinculados", "");
    for (const l of data.links) {
      lines.push(`- [${l.label}](${l.url})${l.note ? ` — ${l.note}` : ""}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
