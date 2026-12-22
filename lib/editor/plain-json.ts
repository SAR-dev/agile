/**
 * ProseMirror node `attrs` are null-prototype objects, which the server-action
 * encoder replaces with a `"$T"` placeholder — round-trip through JSON so the
 * server receives plain objects (and validators see real attrs).
 *
 * Extensions with optional attributes (TextAlign, for one) leave unset values
 * as `undefined`, and ProseMirror still creates an `attrs` object for them.
 * Both are stripped here so a document saved without touching those features
 * is byte-identical to the one that was loaded, and diffs only show real edits.
 */
export function plainEditorJson(editor: { getJSON: () => unknown }): Record<string, unknown> {
  return dropAttachmentPlaceholders(pruneEditorJson(JSON.parse(JSON.stringify(editor.getJSON())))) as Record<string, unknown>;
}

/**
 * Diagram and sketch nodes exist as a placeholder (empty `attachmentId`) from
 * insertion until their editor saves the exported file as an attachment. The
 * content validator rejects that placeholder for persistence, so a draft
 * autosave that runs while the diagram modal is open would fail with a
 * validation error; the placeholder is transient UI state and is dropped here
 * (the node reappears with its attachment id once the diagram is saved).
 */
const ATTACHMENT_NODE_TYPES = new Set(["diagram", "sketch"]);

function isAttachmentPlaceholder(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const node = value as { type?: unknown; attrs?: { attachmentId?: unknown } };
  return typeof node.type === "string" && ATTACHMENT_NODE_TYPES.has(node.type) && !node.attrs?.attachmentId;
}

function dropAttachmentPlaceholders(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((item) => !isAttachmentPlaceholder(item)).map(dropAttachmentPlaceholders);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, dropAttachmentPlaceholders(nested)]));
}

/** JSON with object keys sorted, so a jsonb round-trip compares equal to editor output. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Drops unset attributes (and the empty `attrs` objects they leave) from an editor document. */
export function pruneEditorJson(value: unknown): unknown {
  return pruneEmptyAttrs(value);
}

function pruneEmptyAttrs(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(pruneEmptyAttrs);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "attrs" && entry && typeof entry === "object" && !Array.isArray(entry)) {
      const attrs = Object.fromEntries(Object.entries(entry).filter(([, attr]) => attr !== undefined));
      if (Object.keys(attrs).length > 0) out.attrs = attrs;
      continue;
    }
    out[key] = pruneEmptyAttrs(entry);
  }
  return out;
}
