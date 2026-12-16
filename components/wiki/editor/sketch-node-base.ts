import { Node } from "@tiptap/core";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl } from "@/lib/attachments/urls";

export type SketchAttrs = {
  /** Attachment holding the exported SVG (with the Excalidraw scene embedded). Empty only for the transient insert placeholder. */
  attachmentId: string;
  caption: string;
};

/**
 * Server-safe base definition of the sketch block (no React node view): used by
 * generateHTML on the server (lib/wiki/render-html.ts). The client file
 * (sketch-node.tsx) extends this with the editor face.
 *
 * Like a draw.io diagram, the node stores ONLY the attachment id and an
 * optional caption, never the scene or any SVG (lib/editor/validate-content.ts
 * enforces this). Rendering is an <img> plus caption text; the HTML sanitizer
 * unwraps the wrapper div and caption span in the published view, leaving the
 * image and text, so exported SVG is never injected as markup.
 */
export const SketchNodeBase = Node.create({
  name: "sketch",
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
        parseHTML: (element) => element.querySelector(".wiki-sketch-caption")?.textContent ?? "",
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-sketch]" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as SketchAttrs;
    const caption = typeof attrs.caption === "string" ? attrs.caption : "";
    const validId = attachmentIdFromDownloadUrl(attachmentDownloadUrl(String(attrs.attachmentId ?? "")));
    const children: unknown[] = [];
    if (validId) {
      children.push([
        "img",
        {
          src: attachmentDownloadUrl(validId),
          alt: caption || "Sketch",
          loading: "lazy",
          decoding: "async",
          class: "wiki-sketch-image",
        },
      ]);
    }
    if (caption) {
      children.push(["span", { class: "wiki-sketch-caption" }, caption]);
    }
    return [
      "div",
      {
        class: "wiki-sketch",
        "data-sketch": "",
        "data-attachment-id": String(attrs.attachmentId ?? ""),
      },
      ...children,
    ];
  },
});
