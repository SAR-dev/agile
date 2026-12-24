/**
 * Plain-text extraction from TipTap (ProseMirror) document JSON.
 * Used for the page search index (`content_text`) and previews.
 */

type JsonMark = { type?: string; attrs?: Record<string, unknown> };
type JsonNode = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: JsonMark[]; content?: JsonNode[] };

const BLOCKS_WITH_BLOCKS = new Set(["doc", "listItem", "table", "tableRow", "tableCell", "tableHeader", "panel"]);

function asNode(value: unknown): JsonNode | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonNode) : null;
}

function blockText(node: JsonNode | null, out: string[]): void {
  const n = asNode(node);
  if (!n) return;
  const children = Array.isArray(n.content) ? n.content : [];
  if (BLOCKS_WITH_BLOCKS.has(n.type ?? "")) {
    for (const child of children) blockText(child, out);
    return;
  }
  const text = inlineText(children);
  if (text) out.push(text);
}

function inlineText(children: JsonNode[]): string {
  let text = "";
  for (const child of children) {
    const n = asNode(child);
    if (!n) continue;
    if (typeof n.text === "string") {
      text += n.text;
      continue;
    }
    if (n.type === "mention") {
      const name = (n.attrs as { name?: unknown } | undefined)?.name;
      text += typeof name === "string" ? `@${name}` : "";
      continue;
    }
    if (n.type === "ticket") {
      const attrs = n.attrs as { projectKey?: unknown; number?: unknown } | undefined;
      text += typeof attrs?.projectKey === "string" && typeof attrs?.number === "number" ? `${attrs.projectKey}-${attrs.number}` : "";
      continue;
    }
    if (n.type === "pageLink") {
      // A page link is an id only; its title is resolved at render time and never indexed.
      continue;
    }
    text += Array.isArray(n.content) ? inlineText(n.content) : n.type === "hardBreak" ? "\n" : "";
  }
  return text;
}

export function textFromJson(json: unknown): string {
  const doc = asNode(json);
  const out: string[] = [];
  for (const child of doc?.content ?? []) blockText(child, out);
  return out.join("\n");
}

export type TicketRef = { projectKey: string; number: number };

/** A page reference is a UUID; anything else is not a link this app can resolve. */
export const PAGE_LINK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Target ids of every `pageLink` node in a document, in order, deduplicated.
 * Ids are shape-checked here; whether the target exists and is readable is
 * decided by the workspace-scoped resolver, never by the stored id.
 */
export function pageLinkIdsFromJson(json: unknown): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const walk = (node: JsonNode | null) => {
    const n = asNode(node);
    if (!n) return;
    if (n.type === "pageLink") {
      const pageId = (n.attrs as { pageId?: unknown } | undefined)?.pageId;
      if (typeof pageId === "string" && PAGE_LINK_ID.test(pageId) && !seen.has(pageId)) {
        seen.add(pageId);
        ids.push(pageId);
      }
    }
    for (const child of n.content ?? []) walk(child);
  };
  walk(asNode(json));
  return ids;
}

const TICKET_LINK = /^\/tickets\/([A-Z][A-Z0-9]{0,9})-(\d+)$/;

/**
 * Ticket references found in a document. A reference is either an `ticket` chip
 * node with `projectKey`/`number` attrs, or a link to an ticket such as
 * `/tickets/ENG-42`. Order is preserved; duplicates are collapsed.
 */
export function ticketRefsFromJson(json: unknown): TicketRef[] {
  const refs: TicketRef[] = [];
  const seen = new Set<string>();
  const add = (projectKey: string, number: number) => {
    const key = `${projectKey}:${number}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push({ projectKey, number });
    }
  };
  const walk = (node: JsonNode | null) => {
    const n = asNode(node);
    if (!n) return;
    const attrs = n.attrs ?? {};
    if (n.type === "ticket" && typeof attrs.projectKey === "string" && typeof attrs.number === "number" && Number.isInteger(attrs.number)) {
      add(attrs.projectKey.toUpperCase(), attrs.number);
    }
    if (n.type === "link" && typeof attrs.href === "string") {
      const match = TICKET_LINK.exec(attrs.href);
      if (match) add(match[1], Number(match[2]));
    }
    // TipTap stores links as marks on text, not as a link node. Marks can also
    // arrive malformed (no attrs, or attrs that throw when a value crossed the
    // server-action boundary as a client reference), so never trust them.
    for (const mark of Array.isArray(n.marks) ? n.marks : []) {
      let href: unknown;
      try {
        href = mark?.type === "link" ? mark.attrs?.href : undefined;
      } catch {
        href = undefined;
      }
      if (typeof href !== "string") continue;
      const match = TICKET_LINK.exec(href);
      if (match) add(match[1], Number(match[2]));
    }
    for (const child of n.content ?? []) walk(child);
  };
  walk(asNode(json));
  return refs;
}
