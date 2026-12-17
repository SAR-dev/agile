"use client";

import type { Editor } from "@tiptap/react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Table2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-sm font-normal" aria-label={te("tableControls")}>
          <Table2 className="size-4" />
          {te("table")}
        </Button>
      </DropdownMenuTrigger>
      {/* Keep the editor focused: Radix would otherwise return focus to the trigger after each action. */}
      <DropdownMenuContent align="start" className="w-56" onCloseAutoFocus={(event) => event.preventDefault()}>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().addRowBefore().run())}>
          <ArrowUp className="size-4" /> {te("tableAddRowBefore")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().addRowAfter().run())}>
          <ArrowDown className="size-4" /> {te("tableAddRowAfter")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().deleteRow().run())}>
          <Trash2 className="size-4" /> {te("tableDeleteRow")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().addColumnBefore().run())}>
          <ArrowLeft className="size-4" /> {te("tableAddColumnBefore")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().addColumnAfter().run())}>
          <ArrowRight className="size-4" /> {te("tableAddColumnAfter")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().deleteColumn().run())}>
          <Trash2 className="size-4" /> {te("tableDeleteColumn")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().mergeCells().run())}>{te("tableMergeCells")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().splitCell().run())}>{te("tableSplitCell")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={run(() => editor.chain().focus().toggleHeaderRow().run())}>
          <Check className="size-4" /> {te("tableToggleHeader")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={run(() => editor.chain().focus().deleteTable().run())}>
          <Trash2 className="size-4" /> {te("tableDelete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
