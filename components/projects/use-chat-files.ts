"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { confirmChatFileAction, removeChatFileAction, requestChatFileAction } from "@/app/actions/project-chat";
import { CHAT_FILE_PROBLEM_KEYS, type ChatUploads, chatFileProblem, MAX_FILES_PER_QUESTION } from "@/lib/ai/chat-file-limits";
import type { PendingChatFile } from "./project-chat-files";

/**
 * Files waiting in the composer, per chat. Held by the store, so an upload carries on
 * while another chat or page is on screen. The project is named per call.
 */
export function useChatFiles(workspaceSlug: string) {
  const t = useTranslations("projectChat");
  const te = useTranslations("errors");
  const [byChat, setByChat] = React.useState<Record<string, PendingChatFile[]>>({});
  const ref = React.useRef(byChat);
  const counter = React.useRef(0);

  const update = React.useCallback((chatId: string, change: (current: PendingChatFile[]) => PendingChatFile[]) => {
    ref.current = { ...ref.current, [chatId]: change(ref.current[chatId] ?? []) };
    setByChat(ref.current);
  }, []);

  const upload = React.useCallback(
    async (projectKey: string | null, chatId: string, key: string, file: File) => {
      const scope = { ws: workspaceSlug, projectKey };
      const patch = (change: Partial<PendingChatFile>) =>
        update(chatId, (files) => files.map((item) => (item.key === key ? { ...item, ...change } : item)));
      try {
        const requested = await requestChatFileAction({ ...scope, filename: file.name, sizeBytes: file.size });
        if (!requested.ok) return patch({ error: requested.error.message });
        const { fileId, uploadUrl, contentType } = requested.data;
        const sent = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
        if (!sent.ok) return patch({ error: t("uploadFailed") });
        const confirmed = await confirmChatFileAction({ ...scope, fileId });
        if (!confirmed.ok) return patch({ error: confirmed.error.message });
        // Removed while it was uploading: nothing should be left behind.
        if (!ref.current[chatId]?.some((item) => item.key === key)) {
          await removeChatFileAction({ ...scope, fileId });
          return;
        }
        patch({ id: fileId });
      } catch {
        patch({ error: t("uploadFailed") });
      }
    },
    [workspaceSlug, t, update],
  );

  const addFiles = React.useCallback(
    ({ projectKey, uploads }: { projectKey: string | null; uploads: ChatUploads }, chatId: string, added: readonly File[]) => {
      const room = MAX_FILES_PER_QUESTION - (ref.current[chatId]?.length ?? 0);
      for (const file of added.slice(0, Math.max(room, 0))) {
        counter.current += 1;
        const key = `file-${counter.current}`;
        const problem = chatFileProblem(file.name, file.size, uploads);
        const error = problem ? te(`ai.${CHAT_FILE_PROBLEM_KEYS[problem]}`) : undefined;
        update(chatId, (files) => [...files, { key, name: file.name, sizeBytes: file.size, error }]);
        if (!problem) void upload(projectKey, chatId, key, file);
      }
    },
    [te, update, upload],
  );

  const removeFile = React.useCallback(
    (projectKey: string | null, chatId: string, file: PendingChatFile) => {
      update(chatId, (files) => files.filter((item) => item.key !== file.key));
      // Best effort: the hourly sweep removes whatever is left.
      if (file.id) void removeChatFileAction({ ws: workspaceSlug, projectKey, fileId: file.id }).catch(() => undefined);
    },
    [workspaceSlug, update],
  );

  /** Takes the files off the composer once they are on a question. */
  const clearFiles = React.useCallback((chatId: string) => update(chatId, () => []), [update]);

  return React.useMemo(() => ({ filesByChat: byChat, addFiles, removeFile, clearFiles }), [byChat, addFiles, removeFile, clearFiles]);
}
