"use client";

import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { setDiagramInsertLabel, setSketchInsertLabel } from "./slash-menu";
import { type InsertCommand, InsertDropdown } from "./toolbar";

/**
 * The `+` floating menu for an empty line: shown when the caret rests in an
 * empty top-level paragraph or heading, it opens the same insert commands as
 * the `/` slash menu without typing a slash. Keeps its own BubbleMenu plugin
 * key so it can coexist with the selection bubble menu.
 */
export function BlockPlusMenu({ editor, commands, label }: { editor: Editor; commands: InsertCommand[]; label: string }) {
  const te = useTranslations("editor");
  React.useEffect(() => {
    setDiagramInsertLabel(te("diagramInsert"));
    setSketchInsertLabel(te("sketchInsert"));
  }, [te]);
  if (commands.length === 0) return null;
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="blockPlusMenu"
      shouldShow={({ editor: current, state }) => {
        if (!current.isEditable || !current.isFocused) return false;
        const { from, to } = state.selection;
        if (from !== to) return false;
        const { $from } = state.selection;
        if ($from.depth !== 1) return false;
        const parent = $from.parent;
        if (parent.content.size !== 0) return false;
        if (parent.type.name !== "paragraph" && parent.type.name !== "heading") return false;
        return !current.isActive("codeBlock") && !current.isActive("table");
      }}
      options={{ placement: "left-start", offset: { mainAxis: 6, crossAxis: 0 }, flip: true, shift: { padding: 8 } }}
      className="z-50"
    >
      <InsertDropdown editor={editor} commands={commands}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          onMouseDown={(event) => event.preventDefault()}
          className="text-muted-foreground hover:text-foreground"
        >
          <Plus className="size-4" />
        </Button>
      </InsertDropdown>
    </BubbleMenu>
  );
}
