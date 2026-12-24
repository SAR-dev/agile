import { createTranslator } from "next-intl";
import type { EditorJson } from "@/lib/editor/validate-content";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";
import type { TodoSource, TodoSourceType } from "./sources";

/** Stands in for the link while the sentence is translated; database text cannot contain it. */
const LINK = "\u0000";

/** The starting text of an item made from a source, in the person's language, with a bold link back. */
export function defaultTodoBody(locale: string, type: TodoSourceType, source: TodoSource): EditorJson {
  const t = createTranslator({ locale, messages: locale === "ja" ? ja : en, namespace: "todos" });
  const values = { target: LINK, name: source.author ?? "" };
  const sentence = type === "ticket" ? t("fromTicket", values) : type === "page" ? t("fromPage", values) : t("fromComment", values);
  const [before = "", after = ""] = sentence.split(LINK);
  const content: EditorJson[] = [
    { type: "text", text: before },
    { type: "text", text: source.target, marks: [{ type: "bold" }, { type: "link", attrs: { href: source.href } }] },
    { type: "text", text: after },
  ];
  // ProseMirror has no empty text nodes.
  return { type: "doc", content: [{ type: "paragraph", content: content.filter((node) => node.text !== "") }] };
}
