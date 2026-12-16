import { Node } from "@tiptap/core";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl } from "@/lib/attachments/urls";

export type DiagramAttrs = {
  /** Attachment holding the exported SVG/PNG (with embedded draw.io XML). Empty only for the transient insert placeholder. */
  attachmentId: string;
  caption: string;
};

/**
 * Server-safe base definition of the diagram block (no React node view):
 * used by generateHTML on the server (lib/wiki/render-html.ts). The client
 * file (diagram-node.tsx) extends this with the editor face.
 *
 * The node stores ONLY the attachment id and an optional caption — never
 * raw SVG/XML (lib/editor/validate-content.ts enforces this). Rendering is
 * an <img> plus caption text; the HTML sanitizer unwraps the wrapper div
 * and caption span in the published view, leaving the image and text, so
 * exported SVG is never injected as markup.
 */
export const DiagramNodeBase = Node.create({
  name: "diagram",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      attachmentId: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-attachment-id") ?? "",
        renderHTML: (attributes) => ({ "data-attachment-id": String(attributes.attachmentId ?? "") }),
      },
      caption: {
        default: "",
        parseHTML: (element) => element.querySelector(".wiki-diagram-caption")?.textContent ?? "",
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-diagram]" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as DiagramAttrs;
    const caption = typeof attrs.caption === "string" ? attrs.caption : "";
    const validId = attachmentIdFromDownloadUrl(attachmentDownloadUrl(String(attrs.attachmentId ?? "")));
    const children: unknown[] = [];
    if (validId) {
      children.push([
        "img",
        {
          src: attachmentDownloadUrl(validId),
          alt: caption || "Diagram",
          loading: "lazy",
          decoding: "async",
          class: "wiki-diagram-image",
        },
      ]);
    }
    if (caption) {
      children.push(["span", { class: "wiki-diagram-caption" }, caption]);
    }
    return [
      "div",
      {
        class: "wiki-diagram",
        "data-diagram": "",
        "data-attachment-id": String(attrs.attachmentId ?? ""),
      },
      ...children,
    ];
  },
});
