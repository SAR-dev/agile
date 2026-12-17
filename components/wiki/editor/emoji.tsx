"use client";

import { PluginKey } from "@tiptap/pm/state";
import { Extension, ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { isComposingKey } from "./suggestion-keys";

/** Name → glyph for the picker. Short names, matched as a substring. */
export const EMOJIS: { name: string; char: string }[] = [
  { name: "smile", char: "😄" },
  { name: "grin", char: "😁" },
  { name: "joy", char: "😂" },
  { name: "wink", char: "😉" },
  { name: "thinking", char: "🤔" },
  { name: "neutral", char: "😐" },
  { name: "sad", char: "🙁" },
  { name: "cry", char: "😢" },
  { name: "angry", char: "😠" },
  { name: "heart", char: "❤️" },
  { name: "thumbsup", char: "👍" },
  { name: "thumbsdown", char: "👎" },
  { name: "clap", char: "👏" },
  { name: "wave", char: "👋" },
  { name: "pray", char: "🙏" },
  { name: "muscle", char: "💪" },
  { name: "eyes", char: "👀" },
  { name: "fire", char: "🔥" },
  { name: "sparkles", char: "✨" },
  { name: "star", char: "⭐" },
  { name: "check", char: "✅" },
  { name: "x", char: "❌" },
  { name: "warning", char: "⚠️" },
  { name: "bug", char: "🐛" },
  { name: "rocket", char: "🚀" },
  { name: "tada", char: "🎉" },
  { name: "100", char: "💯" },
  { name: "bulb", char: "💡" },
  { name: "wrench", char: "🔧" },
  { name: "package", char: "📦" },
  { name: "book", char: "📚" },
  { name: "memo", char: "📝" },
  { name: "calendar", char: "📅" },
  { name: "clock", char: "🕒" },
  { name: "link", char: "🔗" },
  { name: "lock", char: "🔒" },
  { name: "key", char: "🔑" },
  { name: "mag", char: "🔍" },
  { name: "pin", char: "📌" },
  { name: "chart", char: "📈" },
];

export type EmojiItem = (typeof EMOJIS)[number];

type EmojiMenuHandle = { onKeyDown: (props: { event: KeyboardEvent }) => boolean };
type EmojiMenuProps = Pick<SuggestionProps<EmojiItem, EmojiItem>, "items" | "query" | "command">;

const EmojiMenuList = React.forwardRef<EmojiMenuHandle, EmojiMenuProps>(function EmojiMenuList({ items, query, command }, ref) {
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
        // A bare ":" is a normal colon: Enter must insert a newline, not the first emoji.
        if (query.trim() === "") return false;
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
    [items, selected, command, query],
  );
  return (
    <Command
      shouldFilter={false}
      value={items[selected]?.name ?? ""}
      onValueChange={(value) => {
        const index = items.findIndex((item) => item.name === value);
        if (index >= 0) setSelected(index);
      }}
      className="w-56 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
    >
      <CommandList label={te("emojiSuggestions")}>
        {items.length === 0 ? (
          <CommandEmpty>{tc("noResultsFound")}</CommandEmpty>
        ) : (
          <CommandGroup>
            {items.map((item, index) => (
              <CommandItem
                key={item.name}
                value={item.name}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => event.preventDefault()}
                onSelect={() => command(item)}
              >
                <span aria-hidden="true">{item.char}</span> :{item.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
});

/** `:` followed by a name opens the picker; choosing inserts the glyph as text. */
export function createEmojiSuggestion() {
  return Extension.create({
    name: "emojiSuggestion",

    addProseMirrorPlugins() {
      return [
        Suggestion<EmojiItem, EmojiItem>({
          editor: this.editor,
          pluginKey: new PluginKey("emojiSuggestion"),
          char: ":",
          allowedPrefixes: null,
          // `state` is the document after the transaction: `editor.state` is still the old one during apply.
          allow: ({ editor, state, range }) => {
            if (editor.isActive("codeBlock") || editor.isActive("code")) return false;
            // Not inside a word, a URL, or a time such as 10:30; punctuation and CJK are fine.
            const before = range.from > 0 ? state.doc.textBetween(range.from - 1, range.from, " ", " ") : "";
            return !/[0-9A-Za-z_]/.test(before);
          },
          items: ({ query }) => {
            const q = query.trim().toLowerCase();
            if (!q) return EMOJIS.slice(0, 8);
            return EMOJIS.filter((emoji) => emoji.name.includes(q)).slice(0, 8);
          },
          command: ({ editor, range, props: item }) => {
            editor.chain().focus().deleteRange(range).insertContent(item.char).run();
          },
          render: () => {
            let renderer: ReactRenderer<EmojiMenuHandle, EmojiMenuProps> | null = null;
            let unmount: (() => void) | null = null;
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(EmojiMenuList, { props, editor: props.editor });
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
