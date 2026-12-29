"use client";

import { useTranslations } from "next-intl";
import type { ProjectChatMessageMetadata } from "./project-chat-provider";

/** What a reply could not read in full. */
export function ReplyNotes({ metadata }: { metadata: ProjectChatMessageMetadata | undefined }) {
  const t = useTranslations("projectChat");
  const notes = [
    metadata?.shortenedFiles?.length ? t("filesShortened", { names: metadata.shortenedFiles.join(", ") }) : null,
    metadata?.missing?.length ? t("referencesMissing", { count: metadata.missing.length }) : null,
    metadata?.shortened?.length ? t("referencesShortened", { names: metadata.shortened.join(", ") }) : null,
    metadata?.contextShortened?.length ? t("context.cut", { names: metadata.contextShortened.join(", ") }) : null,
    metadata?.contextCommentsCut ? t("context.commentsCut") : null,
  ].filter((note): note is string => note !== null);
  return notes.map((note) => (
    <p key={note} className="text-xs text-muted-foreground">
      {note}
    </p>
  ));
}
