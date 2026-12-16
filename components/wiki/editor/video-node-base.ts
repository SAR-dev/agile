import { Node } from "@tiptap/core";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl, forceDownloadUrl } from "@/lib/attachments/urls";

export type VideoAttrs = {
  /** Attachment holding the video file. */
  attachmentId: string;
};

/**
 * Server-safe base definition of the video block (no React node view): used
 * by generateHTML on the server (lib/wiki/render-html.ts). The client file
 * (video-node.tsx) extends this with the editor face.
 *
 * The node stores ONLY the attachment id (lib/editor/validate-content.ts
 * enforces this); the player source is always derived from it. Rendering is a
 * native `<video controls>` plus a download link, so unsupported formats still
 * have a way out. The HTML sanitizer keeps both only when they point at an
 * attachment download.
 */
export const VideoNodeBase = Node.create({
  name: "video",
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
    };
  },

  parseHTML() {
    return [{ tag: "div[data-video]" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as VideoAttrs;
    const validId = attachmentIdFromDownloadUrl(attachmentDownloadUrl(String(attrs.attachmentId ?? "")));
    const children: unknown[] = [];
    if (validId) {
      const src = attachmentDownloadUrl(validId);
      children.push(
        ["video", { src, controls: "", preload: "metadata", playsinline: "", class: "wiki-video-player" }],
        // The editor face localizes this label; the published view relabels it on the client.
        ["a", { href: forceDownloadUrl(src), class: "wiki-video-download" }, "Download video"],
      );
    }
    return ["div", { class: "wiki-video", "data-video": "", "data-attachment-id": String(attrs.attachmentId ?? "") }, ...children];
  },
});
