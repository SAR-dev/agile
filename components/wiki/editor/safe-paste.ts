import { Extension } from "@tiptap/core";
import { Fragment, type Mark, type Node as PMNode, type Schema, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

/**
 * Mirrors the server's save validator (`lib/editor/validate-content.ts`) at
 * paste time so rich-HTML clipboard content can never produce nodes or links
 * that would fail validation (or load off-site images).
 *
 * Markdown paste sanitizes the same way in `markdown-paste.ts`; this plugin
 * covers the `text/html` path used by every TipTap surface (wiki, ticket
 * description, comments, private notes).
 */
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;
const ATTACHMENT_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;

function isSafeHref(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are exactly what this rejects
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed) || trimmed.startsWith("//")) return false;
  return SAFE_HREF.test(trimmed);
}

function textNode(schema: Schema, text: string, marks: readonly Mark[]): PMNode | null {
  return text ? schema.text(text).mark(marks) : null;
}

/** Returns null when the node should be dropped entirely. */
function sanitizeNode(node: PMNode, schema: Schema): PMNode | null {
  // Only workspace attachment downloads may become inline images.
  if (node.type.name === "image") {
    const src = String(node.attrs.src ?? "");
    if (!ATTACHMENT_SRC.test(src)) {
      const label = typeof node.attrs.alt === "string" && node.attrs.alt ? node.attrs.alt : src;
      return textNode(schema, label, []);
    }
    return node;
  }
  const marks = node.marks.filter((mark: Mark) => mark.type.name !== "link" || isSafeHref(mark.attrs.href));
  if (node.isText) {
    const changed = marks.length !== node.marks.length;
    return changed ? textNode(schema, node.text ?? "", marks) : node;
  }
  if (node.content.size === 0) return node;
  return node.copy(sanitizeFragment(node.content, schema)).mark(marks);
}

function sanitizeFragment(fragment: Fragment, schema: Schema): Fragment {
  const nodes: PMNode[] = [];
  fragment.forEach((node) => {
    const clean = sanitizeNode(node, schema);
    if (clean) nodes.push(clean);
  });
  return Fragment.fromArray(nodes);
}

/** Strips unsafe pasted links and remote images before they enter the document. */
export const SafePaste = Extension.create({
  name: "safePaste",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPasted: (slice, view) => new Slice(sanitizeFragment(slice.content, view.state.schema), slice.openStart, slice.openEnd),
        },
      }),
    ];
  },
});
