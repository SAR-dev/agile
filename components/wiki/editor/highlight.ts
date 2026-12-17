import { Highlight } from "@tiptap/extension-highlight";

const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;

/** Browsers normalize style colors to rgb(), so convert both forms back to hex. */
function cssColorToHex(value: string): string | null {
  const trimmed = value.trim();
  if (HEX_COLOR.test(trimmed)) return trimmed;
  const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (!match) return null;
  return `#${[match[1], match[2], match[3]].map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("")}`;
}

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
          // The raw style attribute keeps the authored hex; the computed style is rgb().
          const authored = /background-color\s*:\s*([^;]+)/i.exec(element.getAttribute("style") ?? "")?.[1] ?? "";
          return (
            cssColorToHex(element.getAttribute("data-color") ?? "") ??
            cssColorToHex(authored) ??
            cssColorToHex((element as HTMLElement).style?.backgroundColor ?? "")
          );
        },
        renderHTML: (attributes) => {
          const color = attributes.color;
          return typeof color === "string" && HEX_COLOR.test(color) ? { "data-color": color, style: `background-color: ${color}` } : {};
        },
      },
    };
  },
}).configure({ multicolor: true });
