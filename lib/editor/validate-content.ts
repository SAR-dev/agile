/**
 * Shared TipTap document validation (golden rule 5).
 *
 * Ticket descriptions and wiki page content are both TipTap documents written
 * by the browser and therefore untrusted, so every save is checked for
 * structure before it is stored: allowed node and mark types only, bounded
 * depth, node count and size, safe heading levels, safe link protocols and
 * attachment-only image sources.
 *
 * The check is deliberately independent of TipTap: it validates the shape the
 * editor produces, not the editor itself. Callers pass their own noun for
 * error messages (`Description`, `Page`, …) and any extra node types their
 * editor can produce beyond the shared set.
 */

/**
 * ProseMirror document JSON. TipTap's own `JSONContent` type lives in
 * `@tiptap/core`, which is not a direct dependency, so the shape is declared
 * structurally here.
 */
export type EditorJson = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: EditorJson[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
};

export type ContentValidationOptions = {
  /** Noun used in error messages, e.g. "Description" or "Page". */
  label: string;
  /** Node types this surface allows on top of the shared editor set. */
  extraNodeTypes?: readonly string[];
  /** Node types from the shared set this surface must reject (e.g. media in private notes). */
  deniedNodeTypes?: readonly string[];
};

/** Panel (`panel` node) kinds, mirroring the editor extension in `components/wiki/editor/panel.ts`. */
export const PANEL_KINDS = ["info", "note", "success", "warning", "error"] as const;
export type PanelKind = (typeof PANEL_KINDS)[number];

export function isPanelKind(value: unknown): value is PanelKind {
  return typeof value === "string" && (PANEL_KINDS as readonly string[]).includes(value);
}

const MAX_DEPTH = 20;
const MAX_NODES = 4000;
const MAX_TEXT = 20000;
const MAX_JSON_CHARS = 400_000;
const MAX_ATTR_STRING = 2000;

/** Longest title a collapsible section may carry. */
export const MAX_COLLAPSIBLE_TITLE = 200;

/** Every node type the shared editor can produce (StarterKit + task list + tables + image). */
const BASE_NODE_TYPES = new Set([
  "doc",
  "paragraph",
  "text",
  "hardBreak",
  "heading",
  "horizontalRule",
  "blockquote",
  "codeBlock",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "image",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "panel",
  "ticket",
  "linkEmbed",
  "diagram",
  "sketch",
  "collapsible",
  "video",
  "audio",
  "mention",
]);

const MARK_TYPES = new Set(["bold", "italic", "code", "strike", "underline", "link", "highlight"]);

const TEXT_ALIGNS = new Set(["left", "center", "right", "justify"]);

/** Inline images only ever point at this workspace's attachment downloads. */
const ATTACHMENT_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;

/** Links may be absolute http(s), a mailto/tel, or a same-site path or anchor. */
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

/** Rejects control chars, backslashes and protocol-relative forms that browsers would normalize off-site. */
function isSafeHref(value: string): boolean {
  const trimmed = value.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are exactly what this rejects
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed) || trimmed.startsWith("//")) return false;
  return SAFE_HREF.test(trimmed);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkAttrs(label: string, type: string, attrs: Record<string, unknown>): string | null {
  if ((type === "heading" || type === "paragraph") && attrs.textAlign != null && !TEXT_ALIGNS.has(String(attrs.textAlign))) {
    return `${label} contains an invalid text alignment`;
  }
  if (type === "heading") {
    const level = attrs.level;
    if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 6) {
      return `${label} contains an invalid heading level`;
    }
  }
  if (type === "panel") {
    const kind = attrs.kind;
    if (kind !== undefined && kind !== null && !isPanelKind(kind)) {
      return `${label} contains an invalid panel kind`;
    }
    return null;
  }
  if (type === "mention") {
    for (const key of Object.keys(attrs)) {
      if (key !== "userId" && key !== "name") return `${label} contains an invalid mention`;
    }
    const userId = attrs.userId;
    if (typeof userId !== "string" || !/^[0-9a-fA-F-]{36}$/.test(userId)) return `${label} contains a mention that is not a member`;
    const name = attrs.name;
    if (typeof name !== "string" || name.trim() === "" || name.length > 120) return `${label} contains an invalid mention name`;
    // Control and bidi characters have no place in a display name.
    if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) return `${label} contains an invalid mention name`;
    return null;
  }
  if (type === "ticket") {
    const projectKey = attrs.projectKey;
    const number = attrs.number;
    if (typeof projectKey !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,9}$/.test(projectKey)) {
      return `${label} contains an invalid ticket reference`;
    }
    if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 999_999_999) {
      return `${label} contains an invalid ticket reference`;
    }
    const title = attrs.title;
    if (title !== undefined && title !== null && (typeof title !== "string" || title.length > 255)) {
      return `${label} contains an invalid ticket title`;
    }
    const status = attrs.status;
    if (status !== undefined && status !== null && status !== "todo" && status !== "in_progress" && status !== "done") {
      return `${label} contains an invalid ticket status`;
    }
    return null;
  }
  if (type === "pageLink") {
    // Only the target id is stored; its title is resolved at render time.
    for (const key of Object.keys(attrs)) {
      if (key !== "pageId") return `${label} contains an invalid page link`;
    }
    const pageId = attrs.pageId;
    // Strict UUID shape: the loose `[0-9a-f-]{36}` form would accept 36 dashes.
    if (typeof pageId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pageId)) {
      return `${label} contains an invalid page link`;
    }
    return null;
  }
  if (type === "tocMacro" || type === "childPagesMacro") {
    // Macros carry no attributes: everything they show is derived at render time.
    if (Object.keys(attrs).length > 0) return `${label} contains an invalid macro`;
    return null;
  }
  if (type === "linkEmbed") {
    const url = attrs.url;
    if (typeof url !== "string" || url.length > 2048 || !/^https?:\/\/[^/]+/i.test(url) || /:\/\/(?:[^/?#]*@)/.test(url)) {
      return `${label} contains an invalid link embed`;
    }
    const title = attrs.title;
    if (title !== undefined && title !== null && (typeof title !== "string" || title.length > 300)) {
      return `${label} contains an invalid link embed title`;
    }
    const description = attrs.description;
    if (description !== undefined && description !== null && (typeof description !== "string" || description.length > 1000)) {
      return `${label} contains an invalid link embed description`;
    }
    const image = attrs.image;
    if (image !== undefined && image !== null && (typeof image !== "string" || image.length > 2048 || !/^https?:\/\//i.test(image))) {
      return `${label} contains an invalid link embed image`;
    }
    return null;
  }
  if (type === "diagram" || type === "sketch") {
    // A diagram or sketch node stores ONLY an attachment reference (+ optional
    // caption): the draw.io XML or Excalidraw scene lives inside the stored
    // SVG/PNG attachment bytes, never in the document JSON.
    const noun = type;
    const allowed = new Set(["attachmentId", "caption"]);
    for (const key of Object.keys(attrs)) {
      if (!allowed.has(key)) return `${label} contains an invalid ${noun}`;
    }
    const attachmentId = attrs.attachmentId;
    if (typeof attachmentId !== "string" || !/^[0-9a-fA-F-]{36}$/.test(attachmentId)) {
      return `${label} contains a ${noun} that is not an attachment`;
    }
    const caption = attrs.caption;
    if (caption !== undefined && caption !== null && (typeof caption !== "string" || caption.length > 255)) {
      return `${label} contains an invalid ${noun} caption`;
    }
    return null;
  }
  if (type === "collapsible") {
    // Only the title is stored: whether a section is open is view state, never saved.
    for (const key of Object.keys(attrs)) {
      if (key !== "title") return `${label} contains an invalid collapsible section`;
    }
    const title = attrs.title;
    if (title !== undefined && title !== null && (typeof title !== "string" || title.length > MAX_COLLAPSIBLE_TITLE)) {
      return `${label} contains an invalid collapsible title`;
    }
    return null;
  }
  if (type === "video" || type === "audio") {
    // Like a diagram, a video or audio block is only ever a reference to an attachment.
    for (const key of Object.keys(attrs)) {
      if (key !== "attachmentId") return `${label} contains an invalid ${type}`;
    }
    const attachmentId = attrs.attachmentId;
    if (typeof attachmentId !== "string" || !/^[0-9a-fA-F-]{36}$/.test(attachmentId)) {
      return `${label} contains a ${type} that is not an attachment`;
    }
    return null;
  }
  if (type === "tableCell" || type === "tableHeader") {
    // Pasted tables carry column widths as an array of pixel numbers.
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "colwidth") {
        if (value === null || value === undefined) continue;
        if (
          !Array.isArray(value) ||
          value.length === 0 ||
          value.length > 100 ||
          value.some((width) => typeof width !== "number" || !Number.isInteger(width) || width <= 0 || width > 100_000)
        ) {
          return `${label} contains an invalid column width`;
        }
        continue;
      }
      if (key === "colspan" || key === "rowspan") {
        // Must be the number the schema stores: a string would concatenate in TableMap's width sum.
        if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 1000) {
          return `${label} contains an invalid cell span`;
        }
        continue;
      }
      if (value === null || value === undefined) continue;
      if (typeof value === "number" || typeof value === "boolean" || typeof value === "string") continue;
      return `${label} attribute "${key}" has an unsupported value`;
    }
    return null;
  }
  if (type === "image") {
    const src = attrs.src;
    if (typeof src !== "string" || !ATTACHMENT_SRC.test(src)) return `${label} contains an image that is not an attachment`;
    for (const key of ["alt", "title"] as const) {
      const value = attrs[key];
      if (value !== undefined && value !== null && (typeof value !== "string" || value.length > MAX_ATTR_STRING)) {
        return `${label} contains an invalid image label`;
      }
    }
    return null;
  }
  for (const [key, value] of Object.entries(attrs)) {
    // Unset optional attributes (TextAlign's undefined) carry no value.
    if (value === null || value === undefined) continue;
    if (typeof value === "number" || typeof value === "boolean") continue;
    if (typeof value === "string") {
      if (value.length > MAX_ATTR_STRING) return `${label} attribute "${key}" is too long`;
      if (key === "href" && !isSafeHref(value)) return `${label} contains an unsafe link`;
      continue;
    }
    return `${label} attribute "${key}" has an unsupported value`;
  }
  return null;
}

/** TableMap allocates width × height entries, so bound the worst case the rows can produce. */
const MAX_TABLE_MAP_ENTRIES = 1_000_000;

function checkTableSize(label: string, content: unknown): string | null {
  if (!Array.isArray(content)) return null;
  let totalCols = 0;
  let rows = 0;
  let maxRowspan = 1;
  for (const row of content) {
    if (!isPlainObject(row) || row.type !== "tableRow") continue;
    rows += 1;
    const cells = Array.isArray(row.content) ? row.content : [];
    for (const cell of cells) {
      const attrs = isPlainObject(cell) && isPlainObject(cell.attrs) ? cell.attrs : {};
      totalCols += typeof attrs.colspan === "number" ? attrs.colspan : 1;
      if (typeof attrs.rowspan === "number") maxRowspan = Math.max(maxRowspan, attrs.rowspan);
    }
  }
  // Width never exceeds every column ever occupied, height every row plus the tallest span.
  return totalCols * (rows + maxRowspan) > MAX_TABLE_MAP_ENTRIES ? `${label} contains a table that is too large` : null;
}

function checkMarks(label: string, marks: unknown): string | null {
  if (!Array.isArray(marks)) return `${label} contains invalid formatting`;
  for (const mark of marks) {
    if (!isPlainObject(mark)) return `${label} contains invalid formatting`;
    if (typeof mark.type !== "string" || !MARK_TYPES.has(mark.type)) {
      return `${label} contains unsupported formatting (${String(mark.type)})`;
    }
    if (mark.attrs !== undefined) {
      if (!isPlainObject(mark.attrs)) return `${label} contains invalid formatting`;
      if (mark.type === "highlight") {
        for (const key of Object.keys(mark.attrs)) {
          if (key !== "color") return `${label} contains invalid formatting`;
        }
        const color = mark.attrs.color;
        // "" is what a bare <mark> parses to; treat it as no color.
        if (color !== undefined && color !== null && color !== "" && (typeof color !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(color))) {
          return `${label} contains an invalid highlight color`;
        }
        continue;
      }
      const problem = checkAttrs(label, "mark", mark.attrs);
      if (problem) return problem;
    }
  }
  return null;
}

function checkNode(
  label: string,
  nodeTypes: ReadonlySet<string>,
  deniedNodeTypes: ReadonlySet<string>,
  value: unknown,
  depth: number,
  counter: { nodes: number },
): string | null {
  if (depth > MAX_DEPTH) return `${label} is nested too deeply`;
  counter.nodes += 1;
  if (counter.nodes > MAX_NODES) return `${label} has too many parts`;
  if (!isPlainObject(value)) return `${label} contains an invalid part`;

  const type = value.type;
  if (typeof type !== "string" || !nodeTypes.has(type) || deniedNodeTypes.has(type))
    return `${label} contains an unsupported block (${String(type)})`;
  if ((type === "diagram" || type === "sketch") && !isPlainObject(value.attrs))
    return `${label} contains a ${type} that is not an attachment`;
  if ((type === "video" || type === "audio") && !isPlainObject(value.attrs)) return `${label} contains a ${type} that is not an attachment`;
  // A page link without attrs has no target at all.
  if (type === "pageLink" && !isPlainObject(value.attrs)) return `${label} contains an invalid page link`;
  // Marks are allowed (bolding a mention is normal) and checked separately by checkMarks.
  if (type === "mention" && (!isPlainObject(value.attrs) || value.content !== undefined)) {
    return `${label} contains an invalid mention`;
  }
  if (value.attrs !== undefined) {
    if (!isPlainObject(value.attrs)) return `${label} contains invalid attributes`;
    const problem = checkAttrs(label, type, value.attrs);
    if (problem) return problem;
  }
  if (type === "table") {
    // The schema only allows rows in a table (and cells in a row); anything else breaks the table UI.
    if (Array.isArray(value.content) && value.content.some((child) => !isPlainObject(child) || child.type !== "tableRow")) {
      return `${label} contains an invalid table`;
    }
    const problem = checkTableSize(label, value.content);
    if (problem) return problem;
  }
  if (type === "tableRow" && Array.isArray(value.content)) {
    if (value.content.some((child) => !isPlainObject(child) || (child.type !== "tableCell" && child.type !== "tableHeader"))) {
      return `${label} contains an invalid table row`;
    }
  }
  if (value.marks !== undefined) {
    const problem = checkMarks(label, value.marks);
    if (problem) return problem;
  }
  if (value.text !== undefined) {
    if (typeof value.text !== "string") return `${label} contains invalid text`;
    if (value.text.length > MAX_TEXT) return `${label} text is too long`;
  }
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) return `${label} contains invalid blocks`;
    for (const child of value.content) {
      const problem = checkNode(label, nodeTypes, deniedNodeTypes, child, depth + 1, counter);
      if (problem) return problem;
    }
  }
  return null;
}

/** Returns a human-readable problem, or null when the document is acceptable. */
export function checkContentJson(value: unknown, options: ContentValidationOptions): string | null {
  const { label } = options;
  if (!isPlainObject(value)) return `${label} must be a document`;
  if (value.type !== "doc") return `${label} must be a document`;
  if (JSON.stringify(value).length > MAX_JSON_CHARS) return `${label} is too large`;
  const nodeTypes = options.extraNodeTypes?.length ? new Set([...BASE_NODE_TYPES, ...options.extraNodeTypes]) : BASE_NODE_TYPES;
  const deniedNodeTypes = new Set(options.deniedNodeTypes ?? []);
  return checkNode(label, nodeTypes, deniedNodeTypes, value, 0, { nodes: 0 });
}
