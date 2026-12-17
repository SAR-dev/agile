import { Highlight } from "@tiptap/extension-highlight";

const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;

/**
 * Multicolor highlight that only ever holds a hex color. Pasted HTML can carry
 * named or rgb() colors, which would otherwise be rendered back into a style
 * attribute verbatim; anything that is not hex is dropped instead.
 */
export const SafeHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-color") ?? (element as HTMLElement).style?.backgroundColor ?? "";
          return HEX_COLOR.test(raw.trim()) ? raw.trim() : null;
        },
        renderHTML: (attributes) => {
          const color = attributes.color;
          return typeof color === "string" && HEX_COLOR.test(color) ? { "data-color": color, style: `background-color: ${color}` } : {};
        },
      },
    };
  },
}).configure({ multicolor: true });
