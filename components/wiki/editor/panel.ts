import { Node } from "@tiptap/react";
import { isPanelKind, PANEL_KINDS } from "@/lib/editor/validate-content";

export type { PanelKind } from "@/lib/editor/validate-content";
export { PANEL_KINDS };

/**
 * Confluence-style panel: a block container whose `kind` selects its title
 * icon and colours (see `.wiki-panel` in `app/globals.css`). The kind is
 * rendered as `data-panel` so the published view (generated HTML, then
 * sanitized) keeps it without any React node view.
 */
export const Panel = Node.create({
  name: "panel",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: "info",
        parseHTML: (element) => {
          const kind = element.getAttribute("data-panel");
          return isPanelKind(kind) ? kind : "info";
        },
        renderHTML: (attributes) => ({
          "data-panel": isPanelKind(attributes.kind) ? attributes.kind : "info",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-panel]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, class: "wiki-panel" }, 0];
  },
});
