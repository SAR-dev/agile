"use client";

import { PluginKey } from "@tiptap/pm/state";
import { Extension, ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { GitBranch, PenTool } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { insertDiagramBlock } from "./diagram-node";
import { insertSketchBlock } from "./sketch-node";
import { isComposingKey } from "./suggestion-keys";
import type { InsertCommand } from "./toolbar";

/**
 * Localized slash label for the diagram insert, set by the floating menus on
 * render (the suggestion factory runs outside React, where useTranslations
 * is unavailable). Defaults to the proper noun until then.
 */
let diagramInsertLabel = "Diagram";
export function setDiagramInsertLabel(label: string): void {
  if (label) diagramInsertLabel = label;
}

export const diagramInsertCommand: InsertCommand = {
  id: "diagram",
  get title() {
    return diagramInsertLabel;
  },
  icon: GitBranch,
  run: (editor) => insertDiagramBlock(editor),
};

/** Same as `setDiagramInsertLabel`, for the sketch insert. */
let sketchInsertLabel = "Sketch";
export function setSketchInsertLabel(label: string): void {
  if (label) sketchInsertLabel = label;
}

export const sketchInsertCommand: InsertCommand = {
  id: "sketch",
  get title() {
    return sketchInsertLabel;
  },
  icon: PenTool,
  run: (editor) => insertSketchBlock(editor),
};

type SlashMenuHandle = {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
};

type SlashMenuProps = Pick<SuggestionProps<InsertCommand, InsertCommand>, "items" | "query" | "command">;

const SlashMenuList = React.forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenuList({ items, query, command }, ref) {
  const tc = useTranslations("common");
  const te = useTranslations("editor");
  const [selected, setSelected] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);
  const [prevQuery, setPrevQuery] = React.useState(query);
  // cmdk does not scroll on a controlled value change, so keep the highlighted item visible.
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      listRef.current?.querySelectorAll("[cmdk-item]")[selected]?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  if (prevQuery !== query) {
    setPrevQuery(query);
    setSelected(0);
  }

  React.useImperativeHandle(
    ref,
    () => ({
      onKeyDown: ({ event }) => {
        if (isComposingKey(event)) return false;
        // With no items the caret must keep moving normally.
        if (items.length === 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) return false;
        if (event.key === "ArrowDown") {
          setSelected((current) => (items.length > 0 ? (current + 1) % items.length : 0));
          return true;
        }
        if (event.key === "ArrowUp") {
          setSelected((current) => (items.length > 0 ? (current - 1 + items.length) % items.length : 0));
          return true;
        }
        if (event.key === "Enter") {
          const item = items[selected] ?? items[0];
          if (!item) return false;
          command(item);
          return true;
        }
        return false;
      },
    }),
    [items, selected, command],
  );

  return (
    <Command
      shouldFilter={false}
      value={items[selected]?.id ?? ""}
      onValueChange={(value) => {
        const index = items.findIndex((item) => item.id === value);
        if (index >= 0) setSelected(index);
      }}
      className="w-64 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
    >
      <CommandList ref={listRef} label={te("slashCommands")}>
        {items.length === 0 ? (
          <CommandEmpty>{tc("noResultsFound")}</CommandEmpty>
        ) : (
          <CommandGroup>
            {items.map((item, index) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  onMouseEnter={() => setSelected(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onSelect={() => command(item)}
                >
                  <Icon className="size-4" /> {item.title}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
});

/**
 * `/` slash commands for the wiki page editor. Shares the insert command list
 * with the "+ Insert" dropdown and the `+` floating menu. Positioning uses the
 * suggestion plugin's managed Floating UI mount (no extra dependency).
 */
export function createSlashSuggestion(getCommands: () => InsertCommand[], canUploadMedia: () => boolean = () => true) {
  return Extension.create({
    name: "slashSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<InsertCommand, InsertCommand>({
          editor: this.editor,
          pluginKey: new PluginKey("slashSuggestion"),
          char: "/",
          startOfLine: true,
          allow: ({ editor }) => !editor.isActive("codeBlock") && !editor.isActive("code"),
          items: ({ query }) => {
            // Diagram and sketch need an uploader; other surfaces (e.g. templates) have none.
            const all = [...getCommands(), ...(canUploadMedia() ? [diagramInsertCommand, sketchInsertCommand] : [])];
            const q = query.trim().toLowerCase();
            return q ? all.filter((command) => command.title.toLowerCase().includes(q)) : all;
          },
          command: ({ editor, range, props: item }) => {
            editor.chain().focus().deleteRange(range).run();
            item.run(editor);
          },
          render: () => {
            let renderer: ReactRenderer<SlashMenuHandle, SlashMenuProps> | null = null;
            let unmount: (() => void) | null = null;
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(SlashMenuList, { props, editor: props.editor });
                unmount = props.mount(renderer.element);
              },
              onUpdate: (props) => {
                renderer?.updateProps(props);
              },
              onKeyDown: (props) => renderer?.ref?.onKeyDown(props) ?? false,
              onExit: () => {
                unmount?.();
                renderer?.destroy();
                renderer = null;
                unmount = null;
              },
            };
          },
        }),
      ];
    },
  });
}
