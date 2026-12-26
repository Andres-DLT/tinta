import {
  DECISION_STATUS_LABELS,
  METRIC_STATUS_LABELS,
  PRIORITY_LABELS,
  type BoardData,
} from "./board-schema";

function csvCell(value: string | number): string {
  const str = String(value ?? "");
  // Protege contra inyección de fórmulas al abrir el archivo en Excel.
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

function xmlEscape(value: string | number): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Exporta un panel colaborativo a CSV compatible con Excel (con BOM UTF-8).
 */
export function boardToCsv(title: string, data: BoardData): string {
  const rows: string[] = [];
  rows.push([csvCell(`Panel: ${title.trim() || "Sin título"}`)].join(","));
  rows.push("");

  rows.push("INDICADORES Y METAS");
  rows.push(["Indicador", "Actual", "Meta", "Avance %", "Estado", "Nota"].map(csvCell).join(","));
  for (const m of data.metrics) {
    rows.push(
      [m.label, m.current, m.target, m.progress, METRIC_STATUS_LABELS[m.status], m.note]
        .map(csvCell)
        .join(","),
    );
  }
  rows.push("");

  rows.push("SEGUIMIENTO DE ACTIVIDADES");
  rows.push(
    ["Actividad", "Etapa", "Prioridad", "Responsable", "Fecha", "Área"].map(csvCell).join(","),
  );
  for (const t of data.tasks) {
    rows.push(
      [
        t.title,
        data.stageLabels[t.stage],
        PRIORITY_LABELS[t.priority],
        t.owner,
        t.due,
        t.area,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  rows.push("");

  rows.push("DECISIONES Y VOTACIONES");
  rows.push(["Consulta", "Estado", "Opción", "Votos", "Participantes"].map(csvCell).join(","));
  for (const d of data.decisions) {
    for (const opt of d.options) {
      rows.push(
        [
          d.question,
          DECISION_STATUS_LABELS[d.status],
          opt.label,
          opt.votes.length,
          opt.votes.map((v) => v.userName).join("; "),
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }

  // Prefijo BOM UTF-8 para que Microsoft Excel respete acentos y eñes.
  return `\uFEFF${rows.join("\r\n")}`;
}

function buildWorksheet(name: string, header: string[], body: Array<Array<string | number>>): string {
  const safeName = xmlEscape(name.slice(0, 31));
  const rowXml = (cells: Array<string | number>, style?: string) =>
    `<Row>${cells
      .map((cell) => {
        const type = typeof cell === "number" ? "Number" : "String";
        const val =
          type === "String" && /^[=+\-@\t\r]/.test(String(cell))
            ? `'${String(cell)}`
            : String(cell);
        return `<Cell${style ? ` ss:StyleID="${style}"` : ""}><Data ss:Type="${type}">${xmlEscape(val)}</Data></Cell>`;
      })
      .join("")}</Row>`;

  return [
    `<Worksheet ss:Name="${safeName}">`,
    "<Table>",
    rowXml(header, "Header"),
    ...body.map((r) => rowXml(r)),
    "</Table>",
    "</Worksheet>",
  ].join("");
}

/**
 * Genera un libro de Excel (SpreadsheetML XML 2003, `.xls`) con hojas separadas
 * para Indicadores, Actividades, Decisiones y Recursos sin dependencias externas.
 */
export function boardToExcelXml(title: string, data: BoardData): string {
  const metricsSheet = buildWorksheet(
    "Indicadores",
    ["Indicador", "Actual", "Meta", "Avance %", "Estado", "Nota"],
    data.metrics.map((m) => [
      m.label,
      m.current,
      m.target,
      m.progress,
      METRIC_STATUS_LABELS[m.status],
      m.note,
    ]),
  );

  const tasksSheet = buildWorksheet(
    "Actividades",
    ["Actividad", "Etapa", "Prioridad", "Responsable", "Fecha", "Área"],
    data.tasks.map((t) => [
      t.title,
      data.stageLabels[t.stage],
      PRIORITY_LABELS[t.priority],
      t.owner,
      t.due,
      t.area,
    ]),
  );

  const decisionRows: Array<Array<string | number>> = [];
  for (const d of data.decisions) {
    for (const opt of d.options) {
      decisionRows.push([
        d.question,
        DECISION_STATUS_LABELS[d.status],
        opt.label,
        opt.votes.length,
        opt.votes.map((v) => v.userName).join(", "),
      ]);
    }
  }
  const decisionsSheet = buildWorksheet(
    "Decisiones",
    ["Consulta", "Estado", "Opción", "Votos", "Participantes"],
    decisionRows,
  );

  const linksSheet = buildWorksheet(
    "Recursos",
    ["Nombre", "Enlace", "Descripción"],
    data.links.map((l) => [l.label, l.url, l.note]),
  );

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<?mso-application progid="Excel.Sheet"?>`,
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"`,
    ` xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">`,
    `<DocumentProperties xmlns="urn:schemas-microsoft-com:office:office"><Title>${xmlEscape(title.trim() || "Panel Tinta")}</Title></DocumentProperties>`,
    `<Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#EAE5D9" ss:Pattern="Solid"/></Style></Styles>`,
    metricsSheet,
    tasksSheet,
    decisionsSheet,
    linksSheet,
    `</Workbook>`,
  ].join("");
}
