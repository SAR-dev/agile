import { Node } from "@tiptap/core";

export type MentionData = { userId: string; name: string };

/** The only name form a mention may store: no control/bidi characters, trimmed, capped. */
export function normalizeMentionName(value: string): string {
  return value
    .replace(/^@/, "")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .slice(0, 120);
}

/**
 * Server-safe inline mention: a reference to one member. Only the user id and
 * display name are stored (lib/editor/validate-content.ts enforces both); the
 * published view renders `@Name` inside a styled span.
 */
export const MentionNodeBase = Node.create({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      userId: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-user-id") ?? "",
        renderHTML: (attributes) => ({ "data-user-id": String(attributes.userId ?? "") }),
      },
      name: {
        default: "",
        parseHTML: (element) => normalizeMentionName(element.textContent ?? ""),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-mention]",
        // A pasted span with no usable id or name stays plain text instead of an atom that fails validation on save.
        getAttrs: (element) => {
          const span = element as HTMLElement;
          const userId = span.getAttribute("data-user-id") ?? "";
          const name = normalizeMentionName(span.textContent ?? "");
          if (!/^[0-9a-fA-F-]{36}$/.test(userId) || !name) return false;
          return { userId, name };
        },
      },
    ];
  },

  renderText({ node }) {
    return `@${String(node.attrs.name ?? "")}`;
  },

  renderHTML({ node }) {
    const attrs = node.attrs as MentionData;
    return ["span", { class: "mention", "data-mention": "", "data-user-id": String(attrs.userId ?? "") }, `@${attrs.name}`];
  },
});
