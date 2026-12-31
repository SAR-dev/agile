"use client";

import { selectedRect, TableMap } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Table2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Row/column/cell actions for the table under the cursor, shown in the toolbar
 * in place of the insert button while a table is active. Commands come from
 * TableKit (lib tip tap extension-table).
 */
export function TableControls({ editor }: { editor: Editor }) {
  const te = useTranslations("editor");
  const run = (command: () => boolean) => () => {
    command();
  };
  /** Whether a command applies here (cursor position, merged cells, table size). */
  const can = () => editor.can().chain().focus();
  // The table around the cursor, for states the selection alone does not tell.
  const table = (() => {
    const { $from } = editor.state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (node.type.name === "table") return node;
    }
    return null;
  })();
  const firstRow = table?.firstChild;
  const firstRowIsHeader =
    Boolean(firstRow) &&
    Array.from({ length: firstRow?.childCount ?? 0 }).every((_, index) => firstRow?.child(index).type.name === "tableHeader");
  // Grid dimensions, not cell counts: merged cells and spans make the first row misleading.
  // A malformed table must not crash the toolbar, so a failed lookup hides the controls.
  let tableMap: ReturnType<typeof TableMap.get> | null = null;
  let selectionRect: ReturnType<typeof selectedRect> | null = null;
  try {
    tableMap = table ? TableMap.get(table) : null;
    selectionRect = table ? selectedRect(editor.state) : null;
  } catch {
    tableMap = null;
    selectionRect = null;
  }
  if (!selectionRect) return null;
  const oneRow = selectionRect !== null && tableMap !== null && selectionRect.bottom - selectionRect.top >= tableMap.height;
  const oneColumn = selectionRect !== null && tableMap !== null && selectionRect.right - selectionRect.left >= tableMap.width;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-sm font-normal" aria-label={te("tableControls")}>
          <Table2 className="size-4" />
          {te("table")}
        </Button>
      </DropdownMenuTrigger>
      {/* Keep the editor focused: Radix would otherwise return focus to the trigger after each action. */}
      <DropdownMenuContent
        // Inside the editor, so the menu holding the trigger stays open.
        container={editor.view.dom.parentElement}
        align="start"
        className="w-56"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          editor.commands.focus();
        }}
      >
        <DropdownMenuItem disabled={!can().addRowBefore().run()} onSelect={run(() => editor.chain().focus().addRowBefore().run())}>
          <ArrowUp className="size-4" /> {te("tableAddRowBefore")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!can().addRowAfter().run()} onSelect={run(() => editor.chain().focus().addRowAfter().run())}>
          <ArrowDown className="size-4" /> {te("tableAddRowAfter")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={oneRow || !can().deleteRow().run()} onSelect={run(() => editor.chain().focus().deleteRow().run())}>
          <Trash2 className="size-4" /> {te("tableDeleteRow")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!can().addColumnBefore().run()} onSelect={run(() => editor.chain().focus().addColumnBefore().run())}>
          <ArrowLeft className="size-4" /> {te("tableAddColumnBefore")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!can().addColumnAfter().run()} onSelect={run(() => editor.chain().focus().addColumnAfter().run())}>
          <ArrowRight className="size-4" /> {te("tableAddColumnAfter")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={oneColumn || !can().deleteColumn().run()}
          onSelect={run(() => editor.chain().focus().deleteColumn().run())}
        >
          <Trash2 className="size-4" /> {te("tableDeleteColumn")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!can().mergeCells().run()} onSelect={run(() => editor.chain().focus().mergeCells().run())}>
          {te("tableMergeCells")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!can().splitCell().run()} onSelect={run(() => editor.chain().focus().splitCell().run())}>
          {te("tableSplitCell")}
        </DropdownMenuItem>
        <DropdownMenuCheckboxItem checked={firstRowIsHeader} onCheckedChange={() => editor.chain().focus().toggleHeaderRow().run()}>
          {te("tableToggleHeader")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={run(() => editor.chain().focus().deleteTable().run())}>
          <Trash2 className="size-4" /> {te("tableDelete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
