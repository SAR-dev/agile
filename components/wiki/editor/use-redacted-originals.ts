"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import { inlineImageAttachmentIds } from "@/lib/comments/rich-text";

/**
 * Originals of blurred or cropped images, waiting for the content to be saved:
 * the server refuses to delete a file that saved content still uses, and the
 * edit can still be cancelled. Surfaces whose draft survives a reload pass a
 * `storageKey`, so the queue survives with it.
 */
export function useRedactedOriginals(storageKey?: string) {
  const t = useTranslations("editor");
  const queued = React.useRef(new Set<string>());

  return React.useMemo(() => {
    const key = storageKey ? `redacted-originals:${storageKey}` : null;
    const read = (): string[] => {
      let stored: unknown = [];
      try {
        if (key) stored = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      } catch {
        // Storage is blocked or corrupt: the in-memory queue still works.
      }
      return [...new Set([...queued.current, ...(Array.isArray(stored) ? (stored as string[]) : [])])];
    };
    const write = (ids: string[]) => {
      queued.current = new Set(ids);
      if (!key) return;
      try {
        if (ids.length) window.localStorage.setItem(key, JSON.stringify(ids));
        else window.localStorage.removeItem(key);
      } catch {
        // As above.
      }
    };
    const discard = async (attachmentId: string): Promise<void> => {
      const result = await deleteAttachmentAction({ attachmentId }).catch(() => null);
      if (result?.ok) {
        toast.success(t("originalDeleted"));
        return;
      }
      toast.warning(t("originalKept"), {
        description: result?.error.message,
        duration: Number.POSITIVE_INFINITY,
        action: { label: t("deleteOriginal"), onClick: () => void discard(attachmentId) },
      });
    };
    return {
      add: (attachmentId: string) => write([...new Set([...read(), attachmentId])]),
      clear: () => write([]),
      /** Call after `savedDoc` is stored. An original it still shows (the swap was undone) is kept. */
      flush: async (savedDoc: unknown): Promise<void> => {
        const ids = read();
        write([]);
        const used = inlineImageAttachmentIds(savedDoc);
        await Promise.all(ids.filter((id) => !used.has(id)).map(discard));
      },
    };
  }, [storageKey, t]);
}
