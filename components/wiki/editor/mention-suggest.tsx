"use client";

import { PluginKey } from "@tiptap/pm/state";
import { Extension, ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { type MentionData, normalizeMentionName } from "./mention-node-base";
import { isComposingKey } from "./suggestion-keys";

/** Searches workspace members for the `@` picker (the caller owns workspace scoping). */
export type SearchMembers = (query: string) => Promise<MentionData[]>;

type MentionMenuHandle = { onKeyDown: (props: { event: KeyboardEvent }) => boolean };
type MentionMenuProps = Pick<SuggestionProps<MentionData, MentionData>, "items" | "query" | "command" | "loading">;

const MentionMenuList = React.forwardRef<MentionMenuHandle, MentionMenuProps>(function MentionMenuList(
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
      value={items[selected]?.userId ?? ""}
      onValueChange={(value) => {
        const index = items.findIndex((item) => item.userId === value);
        if (index >= 0) setSelected(index);
      }}
      className="w-64 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
    >
      <CommandList label={te("memberSuggestions")}>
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
                key={item.userId}
                value={item.userId}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onSelect={() => command(item)}
              >
                <span className="truncate">{item.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
});

/** `@` followed by a name opens member search; choosing inserts a mention node. */
export function createMentionSuggestion(search: SearchMembers) {
  return Extension.create({
    name: "mentionSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<MentionData, MentionData>({
          editor: this.editor,
          pluginKey: new PluginKey("mentionSuggestion"),
          char: "@",
          allowedPrefixes: [" ", "\n"],
          // One server query per pause, not per keystroke.
          debounce: 200,
          allow: ({ editor }) => !editor.isActive("codeBlock") && !editor.isActive("code"),
          // The search action rejects terms over 100 characters; cap instead of showing nothing.
          items: async ({ query }) => search(query.trim().slice(0, 100)).catch(() => []),
          command: ({ editor, range, props: member }) => {
            const name = normalizeMentionName(member.name);
            if (!name) return;
            editor
              .chain()
              .focus()
              .deleteRange(range)
              .insertContent({ type: "mention", attrs: { userId: member.userId, name } })
              .run();
          },
          render: () => {
            let renderer: ReactRenderer<MentionMenuHandle, MentionMenuProps> | null = null;
            let unmount: (() => void) | null = null;
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(MentionMenuList, { props, editor: props.editor });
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
