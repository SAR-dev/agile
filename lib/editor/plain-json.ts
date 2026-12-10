/**
 * ProseMirror node `attrs` are null-prototype objects, which the server-action
 * encoder replaces with a `"$T"` placeholder — round-trip through JSON so the
 * server receives plain objects (and validators see real attrs).
 */
export function plainEditorJson(editor: { getJSON: () => unknown }): Record<string, unknown> {
  return JSON.parse(JSON.stringify(editor.getJSON())) as Record<string, unknown>;
}
