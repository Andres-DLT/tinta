import * as Y from "yjs";
import {
  BOARD_SUMMARY_FIELD,
  CONTENT_FIELD,
  TITLE_FIELD,
  type DocumentKind,
} from "./protocol";
import {
  addBoardDecision,
  addBoardMetric,
  addBoardResource,
  addBoardTask,
  setBoardStageLabel,
} from "./board-schema";

export interface WorkspaceTemplate {
  id: string;
  kind: DocumentKind;
  name: string;
  subtitle: string;
  defaultTitle: string;
  badge: string;
}

export const WORKSPACE_TEMPLATES: readonly WorkspaceTemplate[] = [
  {
    id: "project-board",
    kind: "board",
    name: "Seguimiento de proyecto",
    subtitle: "Metas, actividades por etapa, acuerdos y documentos vinculados.",
    defaultTitle: "Seguimiento de proyecto",
    badge: "Recomendado",
  },
  {
    id: "committee-board",
    kind: "board",
    name: "Comité o junta semanal",
    subtitle: "Indicadores ejecutivos, avisos del periodo y votación de decisiones.",
    defaultTitle: "Comité semanal",
    badge: "Dirección",
  },
  {
    id: "department-board",
    kind: "board",
    name: "Operación de área",
    subtitle: "Control continuo para Finanzas, RR. HH., Comercial, Legal u Operaciones.",
    defaultTitle: "Panel operativo del área",
    badge: "Equipos",
  },
  {
    id: "blank-board",
    kind: "board",
    name: "Panel en blanco",
    subtitle: "Empieza desde cero y añade los indicadores y etapas a tu medida.",
    defaultTitle: "",
    badge: "Flexible",
  },
  {
    id: "blank-doc",
    kind: "document",
    name: "Documento en blanco",
    subtitle: "Lienzo editorial limpio con cursores en vivo y formato enriquecido.",
    defaultTitle: "",
    badge: "Editorial",
  },
  {
    id: "minutes-doc",
    kind: "document",
    name: "Minuta de reunión",
    subtitle: "Asistentes, orden del día, acuerdos clave y lista de compromisos.",
    defaultTitle: "Minuta de reunión",
    badge: "Oficina",
  },
  {
    id: "proposal-doc",
    kind: "document",
    name: "Propuesta ejecutiva",
    subtitle: "Contexto, objetivos, alcance, cronograma e inversión estimada.",
    defaultTitle: "Propuesta ejecutiva",
    badge: "Negocio",
  },
] as const;

function pushHeading(fragment: Y.XmlFragment, level: number, text: string) {
  const heading = new Y.XmlElement("heading");
  heading.setAttribute("level", level as unknown as string);
  heading.insert(0, [new Y.XmlText(text)]);
  fragment.insert(fragment.length, [heading]);
}

function pushParagraph(fragment: Y.XmlFragment, text: string) {
  const paragraph = new Y.XmlElement("paragraph");
  if (text) paragraph.insert(0, [new Y.XmlText(text)]);
  fragment.insert(fragment.length, [paragraph]);
}

function pushBulletList(fragment: Y.XmlFragment, items: string[]) {
  const list = new Y.XmlElement("bulletList");
  for (const item of items) {
    const li = new Y.XmlElement("listItem");
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText(item)]);
    li.insert(0, [p]);
    list.insert(list.length, [li]);
  }
  fragment.insert(fragment.length, [list]);
}

/**
 * Inicializa de forma determinista el contenido de un documento o panel nuevo
 * en el servidor cuando aún no existe estado persistido (`state === null`).
 */
export function seedInitialDoc(
  doc: Y.Doc,
  options: {
    title?: string | null;
    kind?: DocumentKind | null;
    templateId?: string | null;
    origin?: unknown;
  },
) {
  const kind: DocumentKind = options.kind === "board" ? "board" : "document";
  const templateId = options.templateId ?? null;
  const initialTitle = (options.title ?? "").trim();

  doc.transact(() => {
    const titleText = doc.getText(TITLE_FIELD);
    if (titleText.length === 0 && initialTitle) {
      titleText.insert(0, initialTitle);
    }

    if (kind === "document") {
      const fragment = doc.getXmlFragment(CONTENT_FIELD);
      if (fragment.length > 0) return;

      if (templateId === "minutes-doc") {
        pushHeading(fragment, 2, "Datos de la sesión");
        pushParagraph(fragment, "Fecha, participantes y objetivo principal de la reunión.");
        pushHeading(fragment, 2, "Puntos tratados y acuerdos");
        pushBulletList(fragment, [
          "Resumen del primer tema revisado y decisión tomada.",
          "Segundo punto de seguimiento y criterios acordados.",
        ]);
        pushHeading(fragment, 2, "Próximos pasos y responsables");
        pushBulletList(fragment, [
          "Responsable 1 — Entregable comprometido y fecha.",
          "Responsable 2 — Validación pendiente con el área correspondiente.",
        ]);
      } else if (templateId === "proposal-doc") {
        pushHeading(fragment, 2, "Resumen ejecutivo");
        pushParagraph(fragment, "Síntesis en tres líneas del problema, la solución propuesta y el impacto esperado.");
        pushHeading(fragment, 2, "Objetivos y alcance");
        pushBulletList(fragment, [
          "Objetivo medible principal del trimestre.",
          "Entregables incluidos en esta fase.",
        ]);
        pushHeading(fragment, 2, "Cronograma y recursos");
        pushParagraph(fragment, "Hitos principales, responsables por área y presupuesto requerido.");
      }
      return;
    }

    // kind === "board"
    const summary = doc.getText(BOARD_SUMMARY_FIELD);

    if (templateId === "project-board") {
      summary.insert(
        0,
        "Objetivo del periodo: coordinar entregas clave entre áreas, mantener visibilidad de avances y resolver bloqueos a tiempo.",
      );
      addBoardMetric(doc, {
        id: "met-1",
        label: "Avance general",
        current: "65%",
        target: "100%",
        progress: 65,
        status: "on_track",
        note: "Hitos principales dentro del calendario",
      });
      addBoardMetric(doc, {
        id: "met-2",
        label: "Presupuesto ejecutado",
        current: "$42,000",
        target: "$60,000",
        progress: 70,
        status: "on_track",
        note: "Sin desviaciones relevantes",
      });
      addBoardMetric(doc, {
        id: "met-3",
        label: "Aprobaciones pendientes",
        current: "1 de 4",
        target: "4 de 4",
        progress: 75,
        status: "at_risk",
        note: "Falta visto bueno final de revisión",
      });
      addBoardTask(doc, {
        id: "tsk-1",
        title: "Consolidar plan de trabajo con líderes de área",
        stage: "done",
        priority: "high",
        owner: "Dirección",
        due: "Completado",
        area: "Planeación",
      });
      addBoardTask(doc, {
        id: "tsk-2",
        title: "Validar presupuesto y alcance con administración",
        stage: "review",
        priority: "high",
        owner: "Finanzas",
        due: "Viernes",
        area: "Finanzas",
      });
      addBoardTask(doc, {
        id: "tsk-3",
        title: "Preparar comunicación y guía para el equipo",
        stage: "in_progress",
        priority: "medium",
        owner: "Operaciones",
        due: "Próxima semana",
        area: "Comunicación",
      });
      addBoardTask(doc, {
        id: "tsk-4",
        title: "Revisión de resultados del primer corte",
        stage: "pending",
        priority: "medium",
        owner: "Coordinación",
        due: "Fin de mes",
        area: "Seguimiento",
      });
      addBoardDecision(doc, {
        id: "dec-1",
        question: "¿Confirmamos la fecha objetivo de presentación ejecutiva?",
        status: "open",
        options: [
          { id: "opt-1", label: "Mantener fecha actual" },
          { id: "opt-2", label: "Ajustar una semana para revisión" },
        ],
      });
      addBoardResource(doc, {
        id: "lnk-1",
        label: "Panel de documentos del equipo",
        url: "/docs",
        note: "Minutas y archivos relacionados en Tinta",
      });
    } else if (templateId === "committee-board") {
      summary.insert(
        0,
        "Orden del día: revisión de indicadores mensuales, aprobación de acuerdos interdepartamentales y asignación de compromisos.",
      );
      addBoardMetric(doc, {
        id: "met-1",
        label: "Cumplimiento trimestral",
        current: "8 de 10",
        target: "10 metas",
        progress: 80,
        status: "on_track",
        note: "Dos líneas de trabajo en seguimiento cercano",
      });
      addBoardMetric(doc, {
        id: "met-2",
        label: "Nivel de servicio",
        current: "96%",
        target: "≥ 95%",
        progress: 96,
        status: "completed",
        note: "Objetivo superado este mes",
      });
      addBoardMetric(doc, {
        id: "met-3",
        label: "Acuerdos cerrados",
        current: "5 de 7",
        target: "7 acuerdos",
        progress: 71,
        status: "on_track",
        note: "Dos puntos abiertos para votación hoy",
      });
      addBoardTask(doc, {
        id: "tsk-1",
        title: "Presentar informe consolidado de resultados",
        stage: "in_progress",
        priority: "high",
        owner: "Dirección General",
        due: "Jueves 11:00",
        area: "Comité",
      });
      addBoardTask(doc, {
        id: "tsk-2",
        title: "Actualizar política interna de proveedores",
        stage: "review",
        priority: "medium",
        owner: "Legal",
        due: "Martes",
        area: "Normativa",
      });
      addBoardDecision(doc, {
        id: "dec-1",
        question: "Prioridad principal de inversión para el próximo trimestre",
        status: "open",
        options: [
          { id: "opt-1", label: "Expansión comercial y cuentas clave" },
          { id: "opt-2", label: "Automatización y eficiencia operativa" },
          { id: "opt-3", label: "Capacitación y crecimiento de equipo" },
        ],
      });
    } else if (templateId === "department-board") {
      setBoardStageLabel(doc, "pending", "Por iniciar");
      setBoardStageLabel(doc, "in_progress", "En gestión");
      setBoardStageLabel(doc, "review", "Por aprobar");
      setBoardStageLabel(doc, "done", "Finalizado");
      summary.insert(
        0,
        "Aviso del área: registra aquí las entregas de la semana, responsables asignados y cualquier solicitud que requiera visto bueno.",
      );
      addBoardMetric(doc, {
        id: "met-1",
        label: "Entregas en tiempo",
        current: "14 / 15",
        target: "100%",
        progress: 93,
        status: "on_track",
        note: "Ritmo estable en la quincena",
      });
      addBoardMetric(doc, {
        id: "met-2",
        label: "Solicitudes abiertas",
        current: "3 activas",
        target: "< 5 activas",
        progress: 85,
        status: "completed",
        note: "Tiempo medio de respuesta: 24 h",
      });
      addBoardTask(doc, {
        id: "tsk-1",
        title: "Cierre de reportes y conciliación mensual",
        stage: "in_progress",
        priority: "high",
        owner: "Coordinación",
        due: "Día 28",
        area: "Operación",
      });
      addBoardTask(doc, {
        id: "tsk-2",
        title: "Integración y bienvenida de nuevos ingresos",
        stage: "pending",
        priority: "medium",
        owner: "Personas",
        due: "Lunes",
        area: "Talento",
      });
    }
  }, options.origin);
}
