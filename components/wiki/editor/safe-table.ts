import { Extension } from "@tiptap/core";
import { TableCell, TableHeader } from "@tiptap/extension-table";
import { Fragment, type Node as PMNode, type Schema, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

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

/** Mirrors lib/editor/validate-content.ts: TableMap allocates width × height entries. */
const MAX_TABLE_MAP_ENTRIES = 1_000_000;

/** Upper bound on TableMap's width × height for one table node. */
export function tableMapUpperBound(table: PMNode): number {
  let totalCols = 0;
  let rows = 0;
  let maxRowspan = 1;
  table.forEach((row) => {
    rows += 1;
    row.forEach((cell) => {
      totalCols += Number(cell.attrs.colspan) || 1;
      maxRowspan = Math.max(maxRowspan, Number(cell.attrs.rowspan) || 1);
    });
  });
  return totalCols * (rows + maxRowspan);
}

/** Replaces tables too large to lay out with their plain text, so TableMap never allocates them. */
function stripOversizedTables(fragment: Fragment, schema: Schema): Fragment {
  const nodes: PMNode[] = [];
  fragment.forEach((node) => {
    if (node.type.name === "table" && tableMapUpperBound(node) > MAX_TABLE_MAP_ENTRIES) {
      const text = node.textContent;
      if (text) nodes.push(schema.text(text));
      return;
    }
    nodes.push(node.content.size > 0 ? node.copy(stripOversizedTables(node.content, schema)) : node);
  });
  return Fragment.fromArray(nodes);
}

/** Drops pasted tables whose grid would be too large, before prosemirror-tables builds a TableMap. */
export const TablePasteGuard = Extension.create({
  name: "tablePasteGuard",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPasted: (slice, view) =>
            new Slice(stripOversizedTables(slice.content, view.state.schema), slice.openStart, slice.openEnd),
        },
      }),
    ];
  },
});
