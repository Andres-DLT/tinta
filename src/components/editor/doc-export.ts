import type { JSONContent } from "@tiptap/core";

function serializeInline(nodes?: JSONContent[]): string {
  if (!nodes) return "";
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "  \n";
      let text = node.text ?? "";
      if (!text) return "";
      const marks = node.marks ?? [];
      for (const mark of marks) {
        if (mark.type === "code") text = `\`${text}\``;
        else if (mark.type === "bold") text = `**${text}**`;
        else if (mark.type === "italic") text = `*${text}*`;
        else if (mark.type === "strike") text = `~~${text}~~`;
        else if (mark.type === "highlight") text = `==${text}==`;
        else if (mark.type === "link" && typeof mark.attrs?.href === "string") {
          text = `[${text}](${mark.attrs.href})`;
        }
      }
      return text;
    })
    .join("");
}

function serializeBlocks(nodes?: JSONContent[], indent = ""): string {
  if (!nodes) return "";
  const out: string[] = [];

  nodes.forEach((node) => {
    switch (node.type) {
      case "heading": {
        const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 2)));
        out.push(`${"#".repeat(level)} ${serializeInline(node.content)}`, "");
        break;
      }
      case "paragraph": {
        out.push(`${indent}${serializeInline(node.content)}`, "");
        break;
      }
      case "bulletList": {
        for (const item of node.content ?? []) {
          const text = serializeBlocks(item.content, `${indent}  `).trim();
          out.push(`${indent}- ${text}`);
        }
        out.push("");
        break;
      }
      case "orderedList": {
        (node.content ?? []).forEach((item, idx) => {
          const text = serializeBlocks(item.content, `${indent}   `).trim();
          out.push(`${indent}${idx + 1}. ${text}`);
        });
        out.push("");
        break;
      }
      case "taskList": {
        for (const item of node.content ?? []) {
          const checked = item.attrs?.checked ? "x" : " ";
          const text = serializeBlocks(item.content, `${indent}  `).trim();
          out.push(`${indent}- [${checked}] ${text}`);
        }
        out.push("");
        break;
      }
      case "blockquote": {
        const inner = serializeBlocks(node.content).trim();
        out.push(
          ...inner.split("\n").map((l) => `> ${l}`),
          "",
        );
        break;
      }
      case "codeBlock": {
        const lang = typeof node.attrs?.language === "string" ? node.attrs.language : "";
        const raw = (node.content ?? []).map((c) => c.text ?? "").join("");
        out.push(`\`\`\`${lang}`, raw, "```", "");
        break;
      }
      case "horizontalRule": {
        out.push("---", "");
        break;
      }
      default: {
        if (node.content) out.push(serializeBlocks(node.content, indent));
      }
    }
  });

  return out.join("\n");
}

/** Convierte el contenido JSON de TipTap + título en un archivo Markdown limpio. */
export function editorJsonToMarkdown(title: string, doc: JSONContent): string {
  const header = `# ${title.trim() || "Documento sin título"}\n\n`;
  const body = serializeBlocks(doc.content).replace(/\n{3,}/g, "\n\n").trim();
  return `${header}${body}\n`;
}
