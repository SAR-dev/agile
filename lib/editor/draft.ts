/**
 * Splits AI draft text into TipTap paragraph nodes on blank lines.
 * The text is inserted as plain paragraphs, never as HTML.
 */
export function draftParagraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => ({ type: "paragraph", content: [{ type: "text", text: part }] }));
}
