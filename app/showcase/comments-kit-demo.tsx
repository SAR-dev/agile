"use client";

import { Link2, Pencil, Trash2, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentActions } from "@/components/comments/comment-actions";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { CommentEmpty } from "@/components/comments/comment-empty";
import { ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
import { CommentRow } from "@/components/comments/comment-row";
import { CommentEditor } from "@/components/tickets/comment-editor";
import { Button } from "@/components/ui/button";
import type { EditorJson } from "@/lib/editor/validate-content";
import { DEMO_PEOPLE } from "./demo-ticket-data";

const [rafi, ana, kenji] = DEMO_PEOPLE;
const noop = () => {};
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** Shared comment kit variants: root, reply, reactions, edited, resolved, deleted, quote, empty and the composer. */
export function CommentsKitDemo() {
  const t = useTranslations("showcase.commentsKit");
  const menu = [
    { id: "edit", label: t("menuEdit"), icon: Pencil, onSelect: noop },
    { id: "link", label: t("menuLink"), icon: Link2, onSelect: noop },
    { id: "delete", label: t("menuDelete"), icon: Trash2, onSelect: noop, danger: true },
  ];
  const actions = <CommentActions onReply={noop} react={<ReactionEmojiPicker emojis={["👍", "🎉", "👀"]} onReact={noop} />} menu={menu} />;
  return (
    <div className="flex max-w-2xl flex-col">
      <CommentRow
        id="kit-1"
        author={rafi}
        createdAt={hoursAgo(2)}
        editedLabel={t("edited")}
        extras={
          <div className="mt-2 flex flex-wrap gap-1">
            <ReactionChip reaction={{ emoji: "👍", count: 2, reacted: true }} onReact={noop} />
            <ReactionChip reaction={{ emoji: "🎉", count: 1 }} onReact={noop} />
          </div>
        }
        actions={actions}
        replies={
          <>
            <CommentRow
              id="kit-1a"
              variant="reply"
              author={ana}
              createdAt={hoursAgo(1)}
              actions={<CommentActions react={<ReactionEmojiPicker emojis={["👍", "🎉", "👀"]} onReact={noop} />} menu={menu} />}
            >
              <p>{t("replyBody")}</p>
            </CommentRow>
            <CommentRow id="kit-1b" variant="reply" author={kenji} createdAt={hoursAgo(26)} deletedText={t("deletedReply")} />
          </>
        }
      >
        <p>{t("rootBody")}</p>
      </CommentRow>
      <CommentRow id="kit-2" author={ana} createdAt={hoursAgo(80)} resolvedLabel={t("resolved")} muted quote={t("quote")} actions={actions}>
        <p>{t("resolvedBody")}</p>
      </CommentRow>
      <CommentRow id="kit-3" author={kenji} createdAt={hoursAgo(200)} deletedText={t("deletedComment")} />
      <CommentRow id="kit-4" author={rafi} createdAt={hoursAgo(1)} highlighted actions={actions}>
        <p>{t("permalinkBody")}</p>
      </CommentRow>
      <CommentEmpty title={t("empty")} />
      <CommentComposerFrame>
        <p className="px-1 py-0.5 text-sm text-muted-foreground">{t("composer")}</p>
      </CommentComposerFrame>
    </div>
  );
}

/** The shared comment editor with its formatting row open and closed. */
export function CommentEditorDemo() {
  const t = useTranslations("showcase.commentsKit");
  const [toolbar, setToolbar] = React.useState(true);
  const [doc, setDoc] = React.useState<EditorJson>({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: t("editorSample") }] }],
  });
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <CommentComposerFrame>
        <CommentEditor
          initialDoc={doc}
          placeholder={t("editorPlaceholder")}
          ariaLabel={t("editorLabel")}
          showToolbar={toolbar}
          onDocChange={setDoc}
          onSubmitShortcut={() => undefined}
        />
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("formatting")}
            aria-pressed={toolbar}
            onClick={() => setToolbar((open) => !open)}
          >
            <Type className="size-4" />
          </Button>
          <span className="flex-1" />
          <Button type="button" size="sm" disabled={!doc.content?.length}>
            {t("send")}
          </Button>
        </div>
      </CommentComposerFrame>
    </div>
  );
}
