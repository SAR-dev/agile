/** Where suggested topics land in an agenda document. Pure, so it can be tested without a page. */

type Block = { type?: string; attrs?: { level?: number }; content?: unknown[] } & Record<string, unknown>;

export type TopicChip = { type: "ticket"; attrs: { projectKey: string; number: number; title: string; status: string } };

/** The agenda heading `agendaSkeleton` writes, per locale. */
const AGENDA_HEADINGS = new Set(["agenda", "議題"]);

function headingText(block: Block): string {
  return (block.content ?? [])
    .map((node) => (node as { text?: unknown }).text)
    .filter((text) => typeof text === "string")
    .join("")
    .trim()
    .toLowerCase();
}

/**
 * Adds one bullet per ticket at the end of the "Agenda" section (before the next heading of the
 * same or a higher level), or at the end of the page when there is no such heading. A trailing
 * bullet list of the section is extended; a trailing empty line is replaced.
 */
export function appendAgendaTopics(doc: unknown, chips: readonly TopicChip[]) {
  const source = (doc ?? {}) as { content?: Block[] } & Record<string, unknown>;
  const blocks = [...(source.content ?? [])];
  const items = chips.map((chip) => ({ type: "listItem", content: [{ type: "paragraph", content: [chip] }] }));

  const start = blocks.findIndex((block) => block.type === "heading" && AGENDA_HEADINGS.has(headingText(block)));
  let end = blocks.length;
  if (start >= 0) {
    const level = blocks[start]?.attrs?.level ?? 2;
    const next = blocks.findIndex((block, i) => i > start && block.type === "heading" && (block.attrs?.level ?? 2) <= level);
    if (next >= 0) end = next;
  }

  let at = end;
  while (at > start + 1 && blocks[at - 1]?.type === "paragraph" && !blocks[at - 1]?.content?.length) at -= 1;
  const before = blocks[at - 1];
  if (before?.type === "bulletList") {
    blocks.splice(at - 1, end - at + 1, { ...before, content: [...(before.content ?? []), ...items] });
  } else {
    blocks.splice(at, end - at, { type: "bulletList", content: items });
  }
  return { ...source, type: "doc", content: blocks };
}
