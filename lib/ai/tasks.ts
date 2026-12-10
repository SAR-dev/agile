import type { Locale } from "@/i18n/config";
import { INPUT_LIMITS } from "./constants";

export type IssueDraftInput = {
  issueKey: string;
  type: string;
  status: string;
  title: string;
  currentText?: string;
  instruction?: string;
  outputLocale: Locale;
};

const LANGUAGE_LINES: Record<Locale, string> = {
  en: "Write the description in English.",
  ja: "Write the description in Japanese (日本語), in polite style (です・ます調). Use '- ' for bullets.",
};

/**
 * Draft-issue-description prompt (docs/ai-integration.md, Appendix C). The system
 * prompt stays in English; only the language line follows the output locale.
 */
export function buildIssueDraftPrompt(input: IssueDraftInput): { system: string; user: string } {
  const system = [
    "You write concise issue descriptions for a software team.",
    "Use short paragraphs and '- ' bullets.",
    "Do not invent links, names, dates or acceptance criteria that the input does not imply.",
    "Return only the description text, no markdown fences.",
    LANGUAGE_LINES[input.outputLocale],
    "If the instruction explicitly asks for another language, follow it.",
  ].join(" ");
  const user = [
    `Issue: ${input.issueKey}`,
    `Type: ${input.type}`,
    `Status: ${input.status}`,
    `Title: ${input.title.slice(0, INPUT_LIMITS.title)}`,
    input.currentText ? `Current description:\n${input.currentText.slice(0, INPUT_LIMITS.currentText)}` : "",
    input.instruction ? `Instruction: ${input.instruction.slice(0, INPUT_LIMITS.instruction)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { system, user };
}

export type PageSummaryInput = { title: string; text: string; outputLocale: Locale };

const SUMMARY_LANGUAGE_LINES: Record<Locale, string> = {
  en: "Write the summary in English.",
  ja: "Write the summary in Japanese (日本語), in polite style (です・ます調). Use '- ' for bullets.",
};

/** Page-summary prompt (docs/ai-integration.md, Appendix C). */
export function buildPageSummaryPrompt(input: PageSummaryInput): { system: string; user: string } {
  const system = [
    "You summarise wiki pages for a software team.",
    "Summarise the page in at most five bullets, preserving decisions and open questions.",
    "Return only the summary.",
    SUMMARY_LANGUAGE_LINES[input.outputLocale],
    "If the instruction explicitly asks for another language, follow it.",
  ].join(" ");
  const user = [`Page: ${input.title.slice(0, INPUT_LIMITS.title)}`, input.text.slice(0, INPUT_LIMITS.currentText)].join("\n");
  return { system, user };
}
