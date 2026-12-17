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
  return pruneEditorJson(JSON.parse(JSON.stringify(editor.getJSON()))) as Record<string, unknown>;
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
