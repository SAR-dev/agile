"use client";

import { PluginKey } from "@tiptap/pm/state";
import { Extension, ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import type { LinkablePage } from "@/lib/wiki/page-links";
import { isComposingKey } from "./suggestion-keys";
import type { SearchPages } from "./use-page-search";

type PageMenuHandle = { onKeyDown: (props: { event: KeyboardEvent }) => boolean };
type PageMenuProps = Pick<SuggestionProps<LinkablePage, LinkablePage>, "items" | "query" | "command" | "loading">;

const PageMenuList = React.forwardRef<PageMenuHandle, PageMenuProps>(function PageMenuList({ items, query, command, loading }, ref) {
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
      value={items[selected]?.id ?? ""}
      onValueChange={(value) => {
        const index = items.findIndex((item) => item.id === value);
        if (index >= 0) setSelected(index);
      }}
      className="w-80 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
    >
      <CommandList label={te("pageLinkSuggestions")}>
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
                key={item.id}
                value={item.id}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onSelect={() => command(item)}
              >
                <span className="truncate">{item.title}</span>
                <span className="ml-auto text-xs text-muted-foreground">{item.spaceKey}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
});

/** `[[` followed by a title opens page search; choosing inserts a page link. */
export function createPageLinkSuggestion(search: SearchPages, onInsert?: (page: LinkablePage) => void) {
  return Extension.create({
    name: "pageLinkSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<LinkablePage, LinkablePage>({
          editor: this.editor,
          pluginKey: new PluginKey("pageLinkSuggestion"),
          char: "[[",
          allowedPrefixes: [" ", "\n"],
          allow: ({ editor }) => !editor.isActive("codeBlock") && !editor.isActive("code"),
          items: async ({ query }) => {
            // A bare `[[` lists recently updated pages; typing narrows them.
            return search(query.trim()).catch(() => []);
          },
          command: ({ editor, range, props: page }) => {
            onInsert?.(page);
            editor
              .chain()
              .focus()
              .deleteRange(range)
              .insertContent({ type: "pageLink", attrs: { pageId: page.id } })
              .run();
          },
          render: () => {
            let renderer: ReactRenderer<PageMenuHandle, PageMenuProps> | null = null;
            let unmount: (() => void) | null = null;
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(PageMenuList, { props, editor: props.editor });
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
