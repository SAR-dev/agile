"use client";

import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { setDiagramInsertLabel, setSketchInsertLabel } from "./slash-menu";

// Module constants for the same reason as the selection menu: new identities make the wrapper dispatch.
const shouldShowPlus: NonNullable<React.ComponentProps<typeof BubbleMenu>["shouldShow"]> = ({ editor, state }) => {
  if (!editor.isEditable || !editor.isFocused) return false;
  const { empty, $from } = state.selection;
  // Top level only, so never inside a list, table, panel or quote.
  if (!empty || $from.depth !== 1 || $from.parent.content.size !== 0) return false;
  return $from.parent.type.name === "paragraph" || $from.parent.type.name === "heading";
};
const PLUS_OPTIONS = { placement: "left-start", offset: 6, flip: true, shift: { padding: 8 } } as const;

/**
 * The `+` button for an empty line. It types `/` for the reader, so the slash
 * menu opens at the caret: one list, and focus never leaves the text. Keeps its
 * own BubbleMenu plugin key so it can coexist with the selection menu.
 */
export function BlockPlusMenu({ editor, label }: { editor: Editor; label: string }) {
  const te = useTranslations("editor");
  React.useEffect(() => {
    setDiagramInsertLabel(te("diagramInsert"));
    setSketchInsertLabel(te("sketchInsert"));
  }, [te]);
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="blockPlusMenu"
      shouldShow={shouldShowPlus}
      options={PLUS_OPTIONS}
      className="z-50 rounded-md border border-border bg-popover shadow-md"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        title={label}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().insertContent("/").run()}
        className="bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Plus className="size-4" />
      </Button>
    </BubbleMenu>
  );
}
