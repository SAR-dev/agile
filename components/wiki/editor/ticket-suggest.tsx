"use client";

import { PluginKey } from "@tiptap/pm/state";
import { Extension, ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { isComposingKey } from "./suggestion-keys";
import type { TicketChipData } from "./ticket-node";

/** Searches tickets by key or title for the `#` shortcut (the caller owns workspace scoping). */
export type SearchTickets = (query: string) => Promise<TicketChipData[]>;

type TicketMenuHandle = { onKeyDown: (props: { event: KeyboardEvent }) => boolean };
type TicketMenuProps = Pick<SuggestionProps<TicketChipData, TicketChipData>, "items" | "query" | "command" | "loading">;

const TicketMenuList = React.forwardRef<TicketMenuHandle, TicketMenuProps>(function TicketMenuList(
  { items, query, command, loading },
  ref,
) {
  const tc = useTranslations("common");
  const te = useTranslations("editor");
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
      value={items[selected] ? `${items[selected].projectKey}-${items[selected].number}` : ""}
      onValueChange={(value) => {
        const index = items.findIndex((item) => `${item.projectKey}-${item.number}` === value);
        if (index >= 0) setSelected(index);
      }}
      className="w-80 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
    >
      <CommandList label={te("ticketSuggestions")}>
        {items.length === 0 ? (
          loading ? (
            <CommandEmpty>{tc("loading")}</CommandEmpty>
          ) : (
            <CommandEmpty>{tc("noResultsFound")}</CommandEmpty>
          )
        ) : (
          <CommandGroup>
            {items.map((item, index) => (
              <CommandItem
                key={`${item.projectKey}-${item.number}`}
                value={`${item.projectKey}-${item.number}`}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onSelect={() => command(item)}
              >
                <span className="font-mono text-xs font-semibold">
                  {item.projectKey}-{item.number}
                </span>
                <span className="truncate">{item.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
});

/** `#` followed by a key or title opens ticket search; choosing inserts a live ticket chip. */
export function createTicketSuggestion(search: SearchTickets) {
  return Extension.create({
    name: "ticketSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<TicketChipData, TicketChipData>({
          editor: this.editor,
          pluginKey: new PluginKey("ticketSuggestion"),
          char: "#",
          allowedPrefixes: [" ", "\n"],
          allow: ({ editor }) => !editor.isActive("codeBlock") && !editor.isActive("code"),
          items: async ({ query }) => {
            const term = query.trim();
            if (!term) return [];
            // The search action rejects terms over 100 characters; cap instead of showing nothing.
            return search(term.slice(0, 100)).catch(() => []);
          },
          command: ({ editor, range, props: chip }) => {
            editor.chain().focus().deleteRange(range).insertContent({ type: "ticket", attrs: chip }).run();
          },
          render: () => {
            let renderer: ReactRenderer<TicketMenuHandle, TicketMenuProps> | null = null;
            let unmount: (() => void) | null = null;
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(TicketMenuList, { props, editor: props.editor });
                unmount = props.mount(renderer.element);
              },
              onUpdate: (props) => renderer?.updateProps(props),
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
