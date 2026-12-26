import { cleanChatTitle } from "./chat-limits";

export type ExportMessage = { role: string; text: string; references?: string[]; files?: string[] };

type ExportLabels = { you: string; assistant: string; references: string; files?: string };

/** The first question, cut the way the server titles a saved chat. */
export function chatTitle(messages: readonly ExportMessage[]): string {
  const first = messages.find((message) => message.role === "user")?.text ?? "";
  return cleanChatTitle(first);
}

export function chatToMarkdown(title: string, messages: readonly ExportMessage[], labels: ExportLabels): string {
  const turns = messages
    // A reply that failed before any text arrived has nothing to show.
    .filter((message) => message.text.trim())
    .map((message) => {
      const speaker = message.role === "user" ? labels.you : labels.assistant;
      const references = message.references?.length ? `\n\n_${labels.references}: ${message.references.join(", ")}_` : "";
      const files = message.files?.length ? `\n\n_${labels.files}: ${message.files.join(", ")}_` : "";
      return `## ${speaker}\n\n${message.text.trim()}${files}${references}`;
    });
  return `${[`# ${title}`, ...turns].join("\n\n")}\n`;
}

export function exportFileName(title: string): string {
  const safe = title
    // Characters Windows or macOS refuse, and control characters.
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  return `${safe || "chat"}.md`;
}
