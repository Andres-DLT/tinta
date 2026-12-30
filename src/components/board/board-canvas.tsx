"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  Calendar,
  Check,
  Columns3,
  ExternalLink,
  FileText,
  Link2,
  Megaphone,
  Plus,
  Search,
  Table2,
  Target,
  Trash2,
  User,
  Vote,
  X,
} from "lucide-react";
import { applyTextDiff, transformPosition } from "@/components/editor/title-input";
import { Button, cn } from "@/components/ui";
import { labelColors } from "@/lib/color";
import {
  DECISION_STATUS_LABELS,
  METRIC_STATUS_LABELS,
  PRIORITY_LABELS,
  TASK_STAGES,
  addBoardDecision,
  addBoardDecisionOption,
  addBoardMetric,
  addBoardResource,
  addBoardTask,
  readBoardData,
  removeBoardDecision,
  removeBoardMetric,
  removeBoardResource,
  removeBoardTask,
  setBoardStageLabel,
  toggleDecisionVote,
  updateBoardDecision,
  updateBoardMetric,
  updateBoardTask,
  type BoardData,
  type BoardMetric,
  type BoardTask,
  type DecisionStatus,
  type MetricStatus,
  type TaskPriority,
  type TaskStage,
} from "@/lib/collab/board-schema";
import { BOARD_SUMMARY_FIELD, type PresenceUser } from "@/lib/collab/protocol";

export interface LinkableWorkspaceDoc {
  id: string;
  title: string;
  kind: "document" | "board";
}

interface RemoteItemPeer {
  id: string;
  name: string;
  color: string;
}

function useBoardSnapshot(doc: Y.Doc): BoardData {
  const [data, setData] = useState<BoardData>(() => readBoardData(doc));

  useEffect(() => {
    const sync = () => setData(readBoardData(doc));
    sync();
    doc.on("update", sync);
    return () => {
      doc.off("update", sync);
    };
  }, [doc]);

  return data;
}

function useItemPresenceMap(awareness: Awareness, selfId: string) {
  const [byItem, setByItem] = useState<Map<string, RemoteItemPeer[]>>(() => new Map());

  useEffect(() => {
    const compute = () => {
      const next = new Map<string, RemoteItemPeer[]>();
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === awareness.clientID) return;
        const s = state as { user?: RemoteItemPeer; activeItemId?: unknown };
        const user = s.user;
        const itemId = typeof s.activeItemId === "string" ? s.activeItemId : null;
        if (!user?.id || user.id === selfId || !itemId) return;
        const list = next.get(itemId) ?? [];
        if (!list.some((u) => u.id === user.id)) {
          list.push(user);
          next.set(itemId, list);
        }
      });
      setByItem(next);
    };

    compute();
    awareness.on("change", compute);
    return () => awareness.off("change", compute);
  }, [awareness, selfId]);

  const setActiveItem = (itemId: string | null) => {
    awareness.setLocalStateField("activeItemId", itemId);
  };

  return { byItem, setActiveItem };
}

function ItemPresenceBadges({ peers }: { peers?: RemoteItemPeer[] }) {
  if (!peers || peers.length === 0) return null;
  return (
    <span className="no-print inline-flex flex-wrap items-center gap-1">
      {peers.map((p) => {
        const c = labelColors(p.color);
        return (
          <span
            key={p.id}
            style={{ backgroundColor: c.background, color: c.text }}
            className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-2xs"
          >
            {p.name}
          </span>
        );
      })}
    </span>
  );
}

/** Área de texto colaborativa carácter a carácter sobre Y.Text. */
function CollaborativeSummary({
  ytext,
  editable,
  peers,
  onFocusItem,
}: {
  ytext: Y.Text;
  editable: boolean;
  peers?: RemoteItemPeer[];
  onFocusItem: (active: boolean) => void;
}) {
  const [value, setValue] = useState(() => ytext.toString());
  const ref = useRef<HTMLTextAreaElement>(null);
  const pendingSel = useRef<[number, number] | null>(null);

  useEffect(() => {
    const onChange = (event: Y.YTextEvent, tx: Y.Transaction) => {
      const el = ref.current;
      if (!tx.local && el && document.activeElement === el) {
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? start;
        pendingSel.current = [
          transformPosition(start, event.delta),
          transformPosition(end, event.delta),
        ];
      }
      setValue(ytext.toString());
    };
    setValue(ytext.toString());
    ytext.observe(onChange);
    return () => ytext.unobserve(onChange);
  }, [ytext]);

  useLayoutEffect(() => {
    const sel = pendingSel.current;
    if (sel && ref.current) {
      ref.current.setSelectionRange(sel[0], sel[1]);
      pendingSel.current = null;
    }
  }, [value]);

  const activeColor = peers?.[0]?.color;

  return (
    <section
      style={activeColor ? { borderColor: activeColor } : undefined}
      className="paper-card rounded-2xl border border-line bg-surface-elevated p-5 transition-colors"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="size-4 text-accent-warm" aria-hidden />
          <h2 className="text-sm font-semibold tracking-tight">Avisos y acuerdos clave</h2>
        </div>
        <ItemPresenceBadges peers={peers} />
      </div>

      {editable ? (
        <textarea
          ref={ref}
          rows={3}
          value={value}
          onFocus={() => onFocusItem(true)}
          onBlur={() => onFocusItem(false)}
          placeholder="Escribe aquí el objetivo del periodo, comunicados importantes o acuerdos vigentes para todo el equipo…"
          onChange={(e) => {
            const next = e.target.value.slice(0, 1200);
            applyTextDiff(ytext, ytext.toString(), next);
            setValue(next);
          }}
          className="w-full resize-y rounded-lg border border-transparent bg-surface px-3 py-2 text-sm leading-relaxed text-fg placeholder:text-muted/65 hover:border-line focus:border-brand focus:bg-surface-elevated focus:outline-none"
        />
      ) : (
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-fg">
          {value.trim() || "Sin avisos registrados."}
        </p>
      )}
    </section>
  );
}

const STATUS_STYLE: Record<MetricStatus, string> = {
  on_track: "bg-brand-soft text-brand",
  completed: "bg-success/15 text-success",
  at_risk: "bg-warning/15 text-warning",
};

const BAR_STYLE: Record<MetricStatus, string> = {
  on_track: "bg-brand",
  completed: "bg-success",
  at_risk: "bg-warning",
};

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  high: "bg-danger/12 text-danger border-danger/25",
  medium: "bg-warning/12 text-warning border-warning/25",
  low: "bg-surface-2 text-muted border-line",
};

export function BoardCanvas({
  doc,
  awareness,
  user,
  editable,
  availableDocs = [],
}: {
  doc: Y.Doc;
  awareness: Awareness;
  user: PresenceUser;
  editable: boolean;
  availableDocs?: LinkableWorkspaceDoc[];
}) {
  const data = useBoardSnapshot(doc);
  const { byItem, setActiveItem } = useItemPresenceMap(awareness, user.id);

  const [taskView, setTaskView] = useState<"stages" | "table">("stages");
  const [taskQuery, setTaskQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>("all");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  const [newOptionText, setNewOptionText] = useState<Record<string, string>>({});
  const [addingLink, setAddingLink] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  const completedTasks = data.tasks.filter((t) => t.stage === "done").length;
  const completionPct =
    data.tasks.length > 0 ? Math.round((completedTasks / data.tasks.length) * 100) : 0;
  const openDecisions = data.decisions.filter((d) => d.status === "open").length;

  const filteredTasks = useMemo(() => {
    const q = taskQuery.trim().toLowerCase();
    return data.tasks.filter((t) => {
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.owner.toLowerCase().includes(q) ||
        t.area.toLowerCase().includes(q)
      );
    });
  }, [data.tasks, priorityFilter, taskQuery]);

  const submitNewLink = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    const created = addBoardResource(doc, {
      label: linkLabel,
      url: linkUrl,
      note: linkNote,
    });
    if (!created) {
      setLinkError("Introduce un enlace válido (https://… o ruta interna /docs/…).");
      return;
    }
    setLinkLabel("");
    setLinkUrl("");
    setLinkNote("");
    setAddingLink(false);
  };

  return (
    <div className="print-sheet mx-auto w-full max-w-6xl space-y-7">
      {/* Cinta ejecutiva de síntesis */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span>
            <strong className="font-mono font-semibold tabular-nums">{data.metrics.length}</strong>{" "}
            <span className="text-muted">indicadores</span>
          </span>
          <span>
            <strong className="font-mono font-semibold tabular-nums">
              {completedTasks}/{data.tasks.length}
            </strong>{" "}
            <span className="text-muted">actividades completadas ({completionPct}%)</span>
          </span>
          <span>
            <strong className="font-mono font-semibold tabular-nums">{openDecisions}</strong>{" "}
            <span className="text-muted">
              {openDecisions === 1 ? "votación abierta" : "votaciones abiertas"}
            </span>
          </span>
        </div>
        <span className="text-muted">Sincronización CRDT activa</span>
      </div>

      {/* 1. Avisos y acuerdos clave */}
      <CollaborativeSummary
        ytext={doc.getText(BOARD_SUMMARY_FIELD)}
        editable={editable}
        peers={byItem.get("summary")}
        onFocusItem={(active) => setActiveItem(active ? "summary" : null)}
      />

      {/* 2. Indicadores y metas */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="size-4 text-brand" aria-hidden />
            <h2 className="font-serif text-lg font-bold tracking-tight">Indicadores y metas</h2>
          </div>
          {editable && (
            <Button
              type="button"
              variant="secondary"
              className="no-print py-1.5 text-xs"
              onClick={() => addBoardMetric(doc)}
            >
              <Plus className="size-3.5" aria-hidden />
              Añadir indicador
            </Button>
          )}
        </div>

        {data.metrics.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-surface/60 p-6 text-center text-sm text-muted">
            No hay indicadores definidos todavía.
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.metrics.map((metric) => (
              <MetricCard
                key={metric.id}
                doc={doc}
                metric={metric}
                editable={editable}
                peers={byItem.get(metric.id)}
                onFocus={(active) => setActiveItem(active ? metric.id : null)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. Seguimiento de actividades */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <Columns3 className="size-4 text-accent-warm" aria-hidden />
            <h2 className="font-serif text-lg font-bold tracking-tight">
              Seguimiento de actividades
            </h2>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Vista de actividades"
              className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setTaskView("stages")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer",
                  taskView === "stages"
                    ? "bg-surface-elevated text-fg shadow-2xs"
                    : "text-muted hover:text-fg",
                )}
              >
                <Columns3 className="size-3.5" aria-hidden />
                Por etapas
              </button>
              <button
                type="button"
                onClick={() => setTaskView("table")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer",
                  taskView === "table"
                    ? "bg-surface-elevated text-fg shadow-2xs"
                    : "text-muted hover:text-fg",
                )}
              >
                <Table2 className="size-3.5" aria-hidden />
                Tabla ejecutiva
              </button>
            </div>

            {editable && (
              <Button
                type="button"
                className="py-1.5 text-xs"
                onClick={() => addBoardTask(doc, { stage: "pending", owner: user.name })}
              >
                <Plus className="size-3.5" aria-hidden />
                Nueva actividad
              </Button>
            )}
          </div>
        </div>

        {/* Barra de filtros de actividades */}
        <div className="no-print flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(["all", "high", "medium", "low"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={cn(
                  "rounded-md border px-2.5 py-1 font-medium transition-colors cursor-pointer",
                  priorityFilter === p
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-surface text-muted hover:text-fg",
                )}
              >
                {p === "all" ? "Todas las prioridades" : `Prioridad ${PRIORITY_LABELS[p].toLowerCase()}`}
              </button>
            ))}
          </div>

          <label className="relative block sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              type="search"
              value={taskQuery}
              onChange={(e) => setTaskQuery(e.target.value)}
              placeholder="Buscar actividad, área o persona…"
              className="w-full rounded-lg border border-line bg-surface-elevated py-1.5 pr-3 pl-8 text-xs focus:border-brand focus:outline-none"
            />
          </label>
        </div>

        {taskView === "stages" ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {TASK_STAGES.map((stage) => {
              const stageTasks = filteredTasks.filter((t) => t.stage === stage);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => {
                    if (editable) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (editable && draggedTaskId) {
                      updateBoardTask(doc, draggedTaskId, { stage });
                      setDraggedTaskId(null);
                    }
                  }}
                  className="flex flex-col rounded-2xl border border-line bg-surface p-3"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                    {editable ? (
                      <input
                        type="text"
                        value={data.stageLabels[stage]}
                        aria-label={`Nombre de etapa ${stage}`}
                        onChange={(e) => setBoardStageLabel(doc, stage, e.target.value)}
                        className="min-w-0 flex-1 rounded px-1 py-0.5 text-xs font-bold tracking-wide uppercase hover:bg-surface-2 focus:bg-surface-elevated focus:outline-1 focus:outline-brand"
                      />
                    ) : (
                      <h3 className="text-xs font-bold tracking-wide uppercase">
                        {data.stageLabels[stage]}
                      </h3>
                    )}
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-muted tabular-nums">
                      {stageTasks.length}
                    </span>
                  </div>

                  <div className="flex-1 space-y-2.5">
                    {stageTasks.map((task) => (
                      <TaskStageCard
                        key={task.id}
                        doc={doc}
                        task={task}
                        stageLabels={data.stageLabels}
                        editable={editable}
                        peers={byItem.get(task.id)}
                        onFocus={(active) => setActiveItem(active ? task.id : null)}
                        onDragStart={() => setDraggedTaskId(task.id)}
                        onDragEnd={() => setDraggedTaskId(null)}
                      />
                    ))}

                    {editable && (
                      <button
                        type="button"
                        onClick={() => addBoardTask(doc, { stage })}
                        className="no-print flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong py-2 text-xs font-medium text-muted transition-colors hover:border-brand hover:text-brand cursor-pointer"
                      >
                        <Plus className="size-3.5" aria-hidden />
                        Añadir aquí
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="paper-card overflow-x-auto rounded-2xl border border-line bg-surface-elevated">
            <table className="w-full min-w-[54rem] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface text-[11px] font-semibold tracking-wider text-muted uppercase">
                  <th className="min-w-[18rem] px-4 py-3">Actividad</th>
                  <th className="px-3 py-3">Etapa</th>
                  <th className="px-3 py-3">Prioridad</th>
                  <th className="px-3 py-3">Responsable</th>
                  <th className="px-3 py-3">Fecha</th>
                  <th className="px-3 py-3">Área</th>
                  {editable && <th className="no-print w-10 px-3 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={editable ? 7 : 6} className="px-4 py-8 text-center text-sm text-muted">
                      No hay actividades que mostrar.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => (
                    <tr
                      key={task.id}
                      onFocus={() => setActiveItem(task.id)}
                      onBlur={() => setActiveItem(null)}
                      className="align-top hover:bg-surface/80"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex flex-col gap-1">
                          {editable ? (
                            <textarea
                              rows={2}
                              value={task.title}
                              aria-label="Descripción de la actividad"
                              onChange={(e) => updateBoardTask(doc, task.id, { title: e.target.value })}
                              className="w-full resize-none rounded px-1.5 py-1 text-sm leading-snug font-medium focus:bg-surface focus:outline-1 focus:outline-brand"
                            />
                          ) : (
                            <span className="text-sm leading-snug font-medium">{task.title}</span>
                          )}
                          <ItemPresenceBadges peers={byItem.get(task.id)} />
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {editable ? (
                          <select
                            value={task.stage}
                            onChange={(e) =>
                              updateBoardTask(doc, task.id, { stage: e.target.value as TaskStage })
                            }
                            className="rounded-md border border-line bg-surface px-2 py-1 text-xs"
                          >
                            {TASK_STAGES.map((st) => (
                              <option key={st} value={st}>
                                {data.stageLabels[st]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{data.stageLabels[task.stage]}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {editable ? (
                          <select
                            value={task.priority}
                            onChange={(e) =>
                              updateBoardTask(doc, task.id, {
                                priority: e.target.value as TaskPriority,
                              })
                            }
                            className="rounded-md border border-line bg-surface px-2 py-1 text-xs"
                          >
                            {(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((pr) => (
                              <option key={pr} value={pr}>
                                {PRIORITY_LABELS[pr]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={cn("rounded border px-2 py-0.5", PRIORITY_STYLE[task.priority])}>
                            {PRIORITY_LABELS[task.priority]}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {editable ? (
                          <input
                            type="text"
                            value={task.owner}
                            placeholder="Asignar…"
                            onChange={(e) => updateBoardTask(doc, task.id, { owner: e.target.value })}
                            className="w-32 rounded px-1.5 py-1 focus:bg-surface focus:outline-1 focus:outline-brand"
                          />
                        ) : (
                          <span>{task.owner || "—"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {editable ? (
                          <input
                            type="text"
                            value={task.due}
                            placeholder="Fecha…"
                            onChange={(e) => updateBoardTask(doc, task.id, { due: e.target.value })}
                            className="w-32 rounded px-1.5 py-1 font-mono focus:bg-surface focus:outline-1 focus:outline-brand"
                          />
                        ) : (
                          <span className="font-mono">{task.due || "—"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {editable ? (
                          <input
                            type="text"
                            value={task.area}
                            placeholder="Área…"
                            onChange={(e) => updateBoardTask(doc, task.id, { area: e.target.value })}
                            className="w-24 rounded px-1.5 py-1 focus:bg-surface focus:outline-1 focus:outline-brand"
                          />
                        ) : (
                          <span>{task.area || "—"}</span>
                        )}
                      </td>
                      {editable && (
                        <td className="no-print px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeBoardTask(doc, task.id)}
                            title="Eliminar actividad"
                            className="grid size-7 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Decisiones/votaciones y Documentos/recursos */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Decisiones y votaciones */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Vote className="size-4 text-brand" aria-hidden />
              <h2 className="font-serif text-lg font-bold tracking-tight">
                Decisiones y votaciones
              </h2>
            </div>
            {editable && (
              <Button
                type="button"
                variant="secondary"
                className="no-print py-1.5 text-xs"
                onClick={() => addBoardDecision(doc)}
              >
                <Plus className="size-3.5" aria-hidden />
                Nueva consulta
              </Button>
            )}
          </div>

          {data.decisions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface/60 p-6 text-center text-sm text-muted">
              Registra acuerdos o abre votaciones rápidas con tu equipo.
            </div>
          ) : (
            <div className="space-y-3">
              {data.decisions.map((decision) => {
                const totalVotes = decision.options.reduce((acc, o) => acc + o.votes.length, 0);
                const peers = byItem.get(decision.id);
                return (
                  <div
                    key={decision.id}
                    onFocus={() => setActiveItem(decision.id)}
                    onBlur={() => setActiveItem(null)}
                    className="paper-card space-y-3 rounded-2xl border border-line bg-surface-elevated p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {editable ? (
                            <select
                              aria-label="Estado de la decisión"
                              value={decision.status}
                              onChange={(e) =>
                                updateBoardDecision(doc, decision.id, {
                                  status: e.target.value as DecisionStatus,
                                })
                              }
                              className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium"
                            >
                              {(Object.keys(DECISION_STATUS_LABELS) as DecisionStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {DECISION_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="rounded bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                              {DECISION_STATUS_LABELS[decision.status]}
                            </span>
                          )}
                          <ItemPresenceBadges peers={peers} />
                        </div>
                        {editable && (
                          <button
                            type="button"
                            onClick={() => removeBoardDecision(doc, decision.id)}
                            title="Eliminar decisión"
                            className="no-print grid size-7 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        )}
                      </div>

                      {editable ? (
                        <textarea
                          rows={2}
                          value={decision.question}
                          aria-label="Pregunta o acuerdo a votar"
                          onChange={(e) =>
                            updateBoardDecision(doc, decision.id, { question: e.target.value })
                          }
                          className="w-full resize-none rounded px-1 py-0.5 text-sm leading-snug font-semibold hover:bg-surface focus:bg-surface focus:outline-1 focus:outline-brand"
                        />
                      ) : (
                        <h3 className="text-sm leading-snug font-semibold">{decision.question}</h3>
                      )}
                    </div>

                    <div className="space-y-2">
                      {decision.options.map((opt) => {
                        const pct =
                          totalVotes > 0 ? Math.round((opt.votes.length / totalVotes) * 100) : 0;
                        const votedByMe = opt.votes.some((v) => v.userId === user.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!editable || decision.status !== "open"}
                            onClick={() =>
                              toggleDecisionVote(doc, decision.id, opt.id, {
                                id: user.id,
                                name: user.name,
                              })
                            }
                            className={cn(
                              "relative block w-full overflow-hidden rounded-xl border p-2.5 text-left text-xs transition-all",
                              votedByMe
                                ? "border-brand bg-brand-soft/45"
                                : "border-line bg-surface hover:border-line-strong",
                              editable && decision.status === "open"
                                ? "cursor-pointer"
                                : "cursor-default",
                            )}
                          >
                            <div
                              style={{ width: `${pct}%` }}
                              className="pointer-events-none absolute inset-y-0 left-0 bg-brand/10 transition-all"
                              aria-hidden
                            />
                            <div className="relative flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 font-medium">
                                {votedByMe && <Check className="size-3.5 text-brand" aria-hidden />}
                                {opt.label}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] font-semibold text-muted tabular-nums">
                                {opt.votes.length} ({pct}%)
                              </span>
                            </div>
                            {opt.votes.length > 0 && (
                              <p className="relative mt-1 truncate text-[11px] text-muted">
                                {opt.votes.map((v) => v.userName).join(", ")}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {editable && decision.status === "open" && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const text = (newOptionText[decision.id] ?? "").trim();
                          if (!text) return;
                          addBoardDecisionOption(doc, decision.id, text);
                          setNewOptionText((prev) => ({ ...prev, [decision.id]: "" }));
                        }}
                        className="no-print flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={newOptionText[decision.id] ?? ""}
                          onChange={(e) =>
                            setNewOptionText((prev) => ({ ...prev, [decision.id]: e.target.value }))
                          }
                          placeholder="Añadir opción…"
                          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
                        />
                        <Button type="submit" variant="secondary" className="px-2.5 py-1 text-xs">
                          Añadir
                        </Button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Documentos y recursos vinculados */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="size-4 text-accent-warm" aria-hidden />
              <h2 className="font-serif text-lg font-bold tracking-tight">
                Documentos y recursos
              </h2>
            </div>
            {editable && (
              <Button
                type="button"
                variant="secondary"
                className="no-print py-1.5 text-xs"
                onClick={() => setAddingLink((v) => !v)}
              >
                <Plus className="size-3.5" aria-hidden />
                Vincular recurso
              </Button>
            )}
          </div>

          {editable && addingLink && (
            <form
              onSubmit={submitNewLink}
              className="no-print paper-card space-y-3 rounded-2xl border border-line bg-surface-elevated p-4"
            >
              {availableDocs.length > 0 && (
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-muted">Elegir un archivo de Tinta</span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const chosen = availableDocs.find((d) => d.id === e.target.value);
                      if (chosen) {
                        setLinkLabel(
                          chosen.title ||
                            (chosen.kind === "board" ? "Panel compartido" : "Documento de Tinta"),
                        );
                        setLinkUrl(`/docs/${chosen.id}`);
                      }
                    }}
                    className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                  >
                    <option value="">— Seleccionar documento o panel —</option>
                    {availableDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.kind === "board" ? "📊 " : "📄 "}
                        {d.title || "Sin título"}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="Nombre del recurso"
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs focus:border-brand focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://… o /docs/…"
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs focus:border-brand focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={linkNote}
                onChange={(e) => setLinkNote(e.target.value)}
                placeholder="Descripción breve (opcional)"
                className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs focus:border-brand focus:outline-none"
              />
              {linkError && <p className="text-xs text-danger">{linkError}</p>}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="py-1 text-xs"
                  onClick={() => setAddingLink(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" className="py-1 text-xs">
                  Guardar vínculo
                </Button>
              </div>
            </form>
          )}

          {data.links.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface/60 p-6 text-center text-sm text-muted">
              Centraliza aquí minutas, políticas, hojas de cálculo o carpetas compartidas del área.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.links.map((item) => {
                const internal = item.url.startsWith("/");
                return (
                  <li
                    key={item.id}
                    className="paper-card flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated px-4 py-3"
                  >
                    <a
                      href={item.url}
                      target={internal ? undefined : "_blank"}
                      rel={internal ? undefined : "noopener noreferrer"}
                      className="flex min-w-0 flex-1 items-start gap-3 group"
                    >
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                        {internal ? (
                          <FileText className="size-4" aria-hidden />
                        ) : (
                          <ExternalLink className="size-4" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold group-hover:text-brand group-hover:underline">
                          {item.label}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {item.note || item.url}
                        </span>
                      </span>
                    </a>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => removeBoardResource(doc, item.id)}
                        title="Quitar vínculo"
                        className="no-print grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function MetricCard({
  doc,
  metric,
  editable,
  peers,
  onFocus,
}: {
  doc: Y.Doc;
  metric: BoardMetric;
  editable: boolean;
  peers?: RemoteItemPeer[];
  onFocus: (active: boolean) => void;
}) {
  const borderColor = peers?.[0]?.color;

  return (
    <article
      style={borderColor ? { borderColor } : undefined}
      onFocus={() => onFocus(true)}
      onBlur={() => onFocus(false)}
      className="paper-card flex flex-col justify-between rounded-2xl border border-line bg-surface-elevated p-4 transition-colors"
    >
      <div className="space-y-2.5">
        {peers && peers.length > 0 && (
          <div className="flex justify-end">
            <ItemPresenceBadges peers={peers} />
          </div>
        )}
        <div className="flex items-start justify-between gap-2">
          {editable ? (
            <input
              type="text"
              value={metric.label}
              aria-label="Nombre del indicador"
              onChange={(e) => updateBoardMetric(doc, metric.id, { label: e.target.value })}
              className="min-w-0 flex-1 rounded px-1 py-0.5 text-xs font-semibold text-muted hover:bg-surface focus:bg-surface focus:text-fg focus:outline-1 focus:outline-brand"
            />
          ) : (
            <h3 className="text-xs font-semibold text-muted">{metric.label}</h3>
          )}

          <div className="flex shrink-0 items-center gap-1">
            {editable ? (
              <select
                value={metric.status}
                aria-label="Estado del indicador"
                onChange={(e) =>
                  updateBoardMetric(doc, metric.id, { status: e.target.value as MetricStatus })
                }
                className={cn(
                  "rounded-md px-2 py-0.5 text-[11px] font-semibold focus:outline-none cursor-pointer",
                  STATUS_STYLE[metric.status],
                )}
              >
                {(Object.keys(METRIC_STATUS_LABELS) as MetricStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {METRIC_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            ) : (
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                  STATUS_STYLE[metric.status],
                )}
              >
                {METRIC_STATUS_LABELS[metric.status]}
              </span>
            )}
            {editable && (
              <button
                type="button"
                onClick={() => removeBoardMetric(doc, metric.id)}
                title="Eliminar indicador"
                className="no-print grid size-6 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          {editable ? (
            <input
              type="text"
              value={metric.current}
              aria-label="Valor actual"
              onChange={(e) => updateBoardMetric(doc, metric.id, { current: e.target.value })}
              className="w-1/2 rounded px-1 py-0.5 font-mono text-2xl font-bold tracking-tight tabular-nums hover:bg-surface focus:bg-surface focus:outline-1 focus:outline-brand"
            />
          ) : (
            <span className="font-mono text-2xl font-bold tracking-tight tabular-nums">
              {metric.current}
            </span>
          )}

          <div className="flex items-center gap-1 text-xs text-muted">
            <span>Meta:</span>
            {editable ? (
              <input
                type="text"
                value={metric.target}
                aria-label="Meta objetivo"
                onChange={(e) => updateBoardMetric(doc, metric.id, { target: e.target.value })}
                className="w-20 rounded px-1 py-0.5 text-right font-mono font-medium hover:bg-surface focus:bg-surface focus:outline-1 focus:outline-brand"
              />
            ) : (
              <span className="font-mono font-medium">{metric.target}</span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div
              style={{ width: `${metric.progress}%` }}
              className={cn("h-full rounded-full transition-all", BAR_STYLE[metric.status])}
            />
          </div>
          {editable ? (
            <input
              type="number"
              min={0}
              max={100}
              value={metric.progress}
              aria-label="Porcentaje de avance"
              onChange={(e) =>
                updateBoardMetric(doc, metric.id, { progress: Number(e.target.value) })
              }
              className="no-print w-13 rounded border border-line bg-surface px-1.5 py-0.5 text-right font-mono text-xs tabular-nums"
            />
          ) : (
            <span className="font-mono text-xs text-muted tabular-nums">{metric.progress}%</span>
          )}
        </div>

        {editable ? (
          <input
            type="text"
            value={metric.note}
            placeholder="Añadir nota ejecutiva…"
            onChange={(e) => updateBoardMetric(doc, metric.id, { note: e.target.value })}
            className="w-full rounded px-1 py-0.5 text-xs text-muted placeholder:text-muted/55 hover:bg-surface focus:bg-surface focus:text-fg focus:outline-1 focus:outline-brand"
          />
        ) : (
          metric.note && <p className="text-xs text-muted">{metric.note}</p>
        )}
      </div>
    </article>
  );
}

function TaskStageCard({
  doc,
  task,
  stageLabels,
  editable,
  peers,
  onFocus,
  onDragStart,
  onDragEnd,
}: {
  doc: Y.Doc;
  task: BoardTask;
  stageLabels: Record<TaskStage, string>;
  editable: boolean;
  peers?: RemoteItemPeer[];
  onFocus: (active: boolean) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const borderColor = peers?.[0]?.color;

  return (
    <article
      draggable={editable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onFocus={() => onFocus(true)}
      onBlur={() => onFocus(false)}
      style={borderColor ? { borderColor } : undefined}
      className={cn(
        "paper-card space-y-2.5 rounded-xl border border-line bg-surface-elevated p-3 transition-all",
        editable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-start justify-between gap-1.5">
        {editable ? (
          <select
            value={task.priority}
            aria-label="Prioridad"
            onChange={(e) =>
              updateBoardTask(doc, task.id, { priority: e.target.value as TaskPriority })
            }
            className={cn(
              "rounded border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer",
              PRIORITY_STYLE[task.priority],
            )}
          >
            {(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((pr) => (
              <option key={pr} value={pr}>
                {PRIORITY_LABELS[pr]}
              </option>
            ))}
          </select>
        ) : (
          <span
            className={cn(
              "rounded border px-1.5 py-0.5 text-[10px] font-semibold",
              PRIORITY_STYLE[task.priority],
            )}
          >
            {PRIORITY_LABELS[task.priority]}
          </span>
        )}

        <div className="flex items-center gap-1">
          <ItemPresenceBadges peers={peers} />
          {editable && (
            <button
              type="button"
              onClick={() => removeBoardTask(doc, task.id)}
              title="Eliminar actividad"
              className="no-print grid size-6 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger cursor-pointer"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {editable ? (
        <textarea
          rows={2}
          value={task.title}
          aria-label="Descripción de la actividad"
          onChange={(e) => updateBoardTask(doc, task.id, { title: e.target.value })}
          className="w-full resize-none rounded px-1 py-0.5 text-sm leading-snug font-medium hover:bg-surface focus:bg-surface focus:outline-1 focus:outline-brand"
        />
      ) : (
        <p className="text-sm leading-snug font-medium">{task.title}</p>
      )}

      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted">
        <label className="flex min-w-[6.5rem] flex-1 items-center gap-1 rounded bg-surface px-1.5 py-1">
          <User className="size-3 shrink-0" aria-hidden />
          {editable ? (
            <input
              type="text"
              value={task.owner}
              placeholder="Responsable"
              onChange={(e) => updateBoardTask(doc, task.id, { owner: e.target.value })}
              className="min-w-0 flex-1 bg-transparent focus:text-fg focus:outline-none"
            />
          ) : (
            <span className="truncate">{task.owner || "Sin asignar"}</span>
          )}
        </label>

        <label className="flex min-w-[7.5rem] flex-1 items-center gap-1 rounded bg-surface px-1.5 py-1">
          <Calendar className="size-3 shrink-0" aria-hidden />
          {editable ? (
            <input
              type="text"
              value={task.due}
              placeholder="Fecha"
              onChange={(e) => updateBoardTask(doc, task.id, { due: e.target.value })}
              className="min-w-0 flex-1 bg-transparent font-mono focus:text-fg focus:outline-none"
            />
          ) : (
            <span className="truncate font-mono">{task.due || "—"}</span>
          )}
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
        {editable ? (
          <input
            type="text"
            value={task.area}
            placeholder="Área / etiqueta"
            onChange={(e) => updateBoardTask(doc, task.id, { area: e.target.value })}
            className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-muted placeholder:text-muted/50 hover:bg-surface focus:bg-surface focus:text-fg focus:outline-none"
          />
        ) : (
          <span className="truncate text-muted">{task.area}</span>
        )}

        {editable && (
          <select
            value={task.stage}
            aria-label="Mover a etapa"
            onChange={(e) =>
              updateBoardTask(doc, task.id, { stage: e.target.value as TaskStage })
            }
            className="no-print rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted hover:text-fg cursor-pointer"
          >
            {TASK_STAGES.map((st) => (
              <option key={st} value={st}>
                → {stageLabels[st]}
              </option>
            ))}
          </select>
        )}
      </div>
    </article>
  );
}
