import { TableCell, TableHeader } from "@tiptap/extension-table";

/**
 * Upper bound on a cell's colspan/rowspan. TableMap allocates width × height
 * entries, so a pasted `colspan="999999999"` would hang or exhaust memory
 * before the document is ever saved (lib/editor/validate-content.ts enforces
 * the same bound on the server).
 */
export const MAX_CELL_SPAN = 1000;

/** A span attribute as a safe integer: missing or junk values become 1, huge ones are capped. */
export function clampCellSpan(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(Math.max(Math.trunc(parsed), 1), MAX_CELL_SPAN);
}

const spanAttributes = {
  colspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => clampCellSpan(element.getAttribute("colspan")),
    renderHTML: (attributes: Record<string, unknown>) => (Number(attributes.colspan) > 1 ? { colspan: String(attributes.colspan) } : {}),
  },
  rowspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => clampCellSpan(element.getAttribute("rowspan")),
    renderHTML: (attributes: Record<string, unknown>) => (Number(attributes.rowspan) > 1 ? { rowspan: String(attributes.rowspan) } : {}),
  },
};

/** TableCell/TableHeader with the span attributes clamped at parse time. */
export const SafeTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...spanAttributes };
  },
});

export const SafeTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...spanAttributes };
  },
});
