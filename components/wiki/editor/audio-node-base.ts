import { Node } from "@tiptap/core";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl, forceDownloadUrl } from "@/lib/attachments/urls";

export type AudioAttrs = {
  /** Attachment holding the audio file. */
  attachmentId: string;
};

/**
 * Server-safe base definition of the audio block (no React node view): used by
 * generateHTML on the server (lib/wiki/render-html.ts). The client file
 * (audio-node.tsx) extends this with the editor face. Mirrors the video block:
 * the node stores ONLY the attachment id, and the player source is derived from it.
 */
export const AudioNodeBase = Node.create({
  name: "audio",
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
    return [{ tag: "div[data-audio]" }];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as AudioAttrs;
    const validId = attachmentIdFromDownloadUrl(attachmentDownloadUrl(String(attrs.attachmentId ?? "")));
    const children: unknown[] = [];
    if (validId) {
      const src = attachmentDownloadUrl(validId);
      children.push(
        ["audio", { src, controls: "", preload: "metadata", class: "wiki-audio-player" }],
        // The editor face localizes this label; the published view relabels it on the client.
        ["a", { href: forceDownloadUrl(src), class: "wiki-audio-download" }, "Download audio"],
      );
    }
    return ["div", { class: "wiki-audio", "data-audio": "", "data-attachment-id": String(attrs.attachmentId ?? "") }, ...children];
  },
});
