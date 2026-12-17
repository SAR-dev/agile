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
import type { InsertCommand } from "./toolbar";

/**
 * Localized slash label for the diagram insert, set by WikiToolbar on
 * render (the suggestion factory runs outside React, where useTranslations
 * is unavailable). Defaults to the proper noun until then.
 */
let diagramInsertLabel = "Diagram";
export function setDiagramInsertLabel(label: string): void {
  if (label) diagramInsertLabel = label;
}

const diagramInsertCommand: InsertCommand = {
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

const sketchInsertCommand: InsertCommand = {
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
  const [selected, setSelected] = React.useState(0);
  const [prevQuery, setPrevQuery] = React.useState(query);
  if (prevQuery !== query) {
    setPrevQuery(query);
    setSelected(0);
  }

  React.useImperativeHandle(
    ref,
    () => ({
      onKeyDown: ({ event }) => {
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
    <Command shouldFilter={false} className="w-64 overflow-hidden rounded-lg border border-border bg-popover shadow-md">
      <CommandList>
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
                  data-selected={index === selected || undefined}
                  className={index === selected ? "bg-accent" : undefined}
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
export function createSlashSuggestion(getCommands: () => InsertCommand[]) {
  return Extension.create({
    name: "slashSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<InsertCommand, InsertCommand>({
          editor: this.editor,
          pluginKey: new PluginKey("slashSuggestion"),
          char: "/",
          startOfLine: true,
          items: ({ query }) => {
            const all = [...getCommands(), diagramInsertCommand, sketchInsertCommand];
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
