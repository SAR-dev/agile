"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * The link editor row shown by the bubble menu's Link button: the current
 * href (when the selection is already linked), Apply, Remove and Cancel.
 * The same safe protocols the server validator allows.
 */
export function EditorLinkForm({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const [value, setValue] = React.useState(() => String(editor.getAttributes("link").href ?? ""));
  const href = value.trim();
  const valid = /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(href) && !href.startsWith("//");
  const apply = () => {
    if (!valid) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    onClose();
  };
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        // React bubbles submit through the portal; an editor inside a form must not submit it.
        event.stopPropagation();
        apply();
      }}
    >
      <Input
        aria-label={te("linkUrl")}
        placeholder={te("linkPlaceholder")}
        value={value}
        autoFocus
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // Close only this form, not a dialog or composer around the editor.
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className="h-7 min-w-0 flex-1 text-xs"
      />
      <Button type="submit" size="sm" variant="secondary" disabled={!valid}>
        {te("apply")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={!editor.isActive("link")}
        onClick={() => {
          editor.chain().focus().unsetLink().run();
          onClose();
        }}
      >
        {te("remove")}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>
        {tc("cancel")}
      </Button>
    </form>
  );
}
