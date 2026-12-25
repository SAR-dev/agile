"use client";

import { FileImage, FileText, RotateCcw, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { BLOCKED_EXTENSIONS } from "@/lib/attachments/limits";
import type { AttachmentView } from "@/lib/attachments/types";
import { startUpload, UPLOAD_UNREACHABLE, type UploadParent } from "@/lib/attachments/upload-client";
import { formatBytes } from "@/lib/format/bytes";
import { ABSOLUTE_MAX_FILE_SIZE_BYTES } from "@/lib/images/context";
import { cn } from "@/lib/utils";

export type UploadItem = {
  localId: string;
  file: File;
  status: "queued" | "uploading" | "done" | "error";
  /** 0–100 while uploading. */
  progress: number;
  error?: string;
  attachment?: AttachmentView;
};

/** Three at a time: fast enough, and still leaves room for the UI to breathe. */
const CONCURRENCY = 3;

let sequence = 0;
function nextLocalId(): string {
  sequence += 1;
  return `upload-${Date.now().toString(36)}-${sequence}`;
}

/** Client-side pre-flight so an empty or oversized file fails before a round trip. */
export function useValidateFile(): (file: File) => string | null {
  const t = useTranslations("uploads");
  return (file: File) => {
    if (file.size === 0) return t("emptyFile", { name: file.name });
    // Early sanity check only; the per-context limit is enforced by the
    // server at upload-request time, before any bytes are transferred.
    if (file.size > ABSOLUTE_MAX_FILE_SIZE_BYTES)
      return t("tooLarge", { name: file.name, limit: Math.round(ABSOLUTE_MAX_FILE_SIZE_BYTES / 1024 / 1024) });
    const extension = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : "";
    if (BLOCKED_EXTENSIONS.has(extension)) return t("blockedType", { name: file.name });
    return null;
  };
}

export type UploadQueue = {
  items: UploadItem[];
  /** Files that finished and are ready to reference. */
  done: AttachmentView[];
  /** True while anything is queued or in flight — use it to block Save/Submit. */
  uploading: boolean;
  add: (files: File[] | FileList) => void;
  cancel: (localId: string) => void;
  retry: (localId: string) => void;
  remove: (localId: string) => void;
  reset: () => void;
};

/**
 * One upload queue for every surface that takes files: create dialog, ticket page,
 * comments and the editor. Validates up front, uploads three at a time with real
 * progress, and supports cancel and retry without re-selecting the file.
 *
 * The list lives in a ref so `add()` can start work in the same tick it is called;
 * `force()` just asks React to re-read it.
 */
export function useUploadQueue(parent: UploadParent | null): UploadQueue {
  const t = useTranslations("uploads");
  const validateFile = useValidateFile();
  const itemsRef = React.useRef<UploadItem[]>([]);
  const [, force] = React.useReducer((count: number) => count + 1, 0);
  const pendingRef = React.useRef<string[]>([]);
  const activeRef = React.useRef(0);
  const abortsRef = React.useRef(new Map<string, () => void>());
  const parentRef = React.useRef(parent);
  parentRef.current = parent;
  const runRef = React.useRef<(localId: string) => void>(() => {});

  const replace = (localId: string, next: Partial<UploadItem>) => {
    itemsRef.current = itemsRef.current.map((item) => (item.localId === localId ? { ...item, ...next } : item));
    force();
  };

  const drop = (localId: string) => {
    abortsRef.current.get(localId)?.();
    abortsRef.current.delete(localId);
    pendingRef.current = pendingRef.current.filter((id) => id !== localId);
    itemsRef.current = itemsRef.current.filter((item) => item.localId !== localId);
    force();
  };

  const pump = () => {
    while (activeRef.current < CONCURRENCY && pendingRef.current.length > 0) {
      const localId = pendingRef.current.shift();
      if (localId) runRef.current(localId);
    }
  };

  const describe = (error: unknown) => {
    if (!(error instanceof Error)) return t("uploadFailed");
    return error.message === UPLOAD_UNREACHABLE ? t("unreachable") : error.message;
  };

  const run = (localId: string) => {
    const item = itemsRef.current.find((entry) => entry.localId === localId);
    const parent = parentRef.current;
    if (!item) return;
    if (!parent) {
      replace(localId, { status: "error", error: t("needTicketContext") });
      return;
    }
    activeRef.current += 1;
    replace(localId, { status: "uploading", progress: 0, error: undefined });
    const handle = startUpload(parent, item.file, (percent) => replace(localId, { progress: percent }));
    abortsRef.current.set(localId, handle.abort);
    handle.promise
      .then((attachment) => replace(localId, { status: "done", progress: 100, attachment, error: undefined }))
      .catch((error: unknown) => replace(localId, { status: "error", error: describe(error) }))
      .finally(() => {
        abortsRef.current.delete(localId);
        activeRef.current -= 1;
        pump();
      });
  };
  runRef.current = run;

  const add = (files: File[] | FileList) => {
    const added: UploadItem[] = Array.from(files).map((file) => {
      const problem = validateFile(file);
      return {
        localId: nextLocalId(),
        file,
        status: problem ? "error" : "queued",
        progress: 0,
        error: problem ?? undefined,
      };
    });
    if (added.length === 0) return;
    itemsRef.current = [...itemsRef.current, ...added];
    for (const item of added) if (item.status === "queued") pendingRef.current.push(item.localId);
    force();
    pump();
  };

  const retry = (localId: string) => {
    const item = itemsRef.current.find((entry) => entry.localId === localId);
    if (item?.status !== "error") return;
    if (item.attachment) {
      // Already on the server; retrying would upload it twice.
      replace(localId, { status: "done", progress: 100, error: undefined });
      return;
    }
    // A client-side validation error can never succeed on retry; re-check so
    // Retry cannot bypass the file rules.
    const problem = validateFile(item.file);
    if (problem) {
      replace(localId, { status: "error", error: problem });
      return;
    }
    replace(localId, { status: "queued", progress: 0, error: undefined });
    pendingRef.current.push(localId);
    pump();
  };

  const reset = () => {
    for (const localId of abortsRef.current.keys()) abortsRef.current.get(localId)?.();
    abortsRef.current.clear();
    itemsRef.current = [];
    pendingRef.current = [];
    force();
  };

  const items = itemsRef.current;
  return {
    items,
    done: items.flatMap((item) => (item.status === "done" && item.attachment ? [item.attachment] : [])),
    uploading: items.some((item) => item.status === "queued" || item.status === "uploading"),
    add,
    cancel: drop,
    retry,
    remove: drop,
    reset,
  };
}

/** Local preview of an image being uploaded (object URL, released on unmount); other files get an icon. */
function UploadThumb({ file }: { file: File }) {
  const isImage = file.type.startsWith("image/");
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!isImage) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, isImage]);
  const Icon = isImage ? FileImage : FileText;
  return (
    <span
      data-slot="upload-thumb"
      className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground"
    >
      {url ? (
        <Image src={url} alt="" fill unoptimized sizes="36px" className="object-cover" />
      ) : (
        <Icon className="size-4" aria-hidden="true" />
      )}
    </span>
  );
}

type UploadListProps = {
  items: UploadItem[];
  onCancel?: (localId: string) => void;
  onRetry?: (localId: string) => void;
  onRemove?: (localId: string) => void;
  className?: string;
};

/** Per-file progress with cancel and retry; hidden entirely when there is nothing to show. */
export function UploadList({ items, onCancel, onRetry, onRemove, className }: UploadListProps) {
  const t = useTranslations("uploads");
  const tc = useTranslations("common");
  if (items.length === 0) return null;
  return (
    <ul data-slot="upload-list" className={cn("flex flex-col gap-2", className)}>
      {items.map((item) => {
        return (
          <li key={item.localId} className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2">
            <UploadThumb file={item.file} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm">{item.file.name}</span>
              </div>
              {item.status === "uploading" ? (
                <div className="flex items-center gap-2">
                  <Progress value={item.progress} className="h-1" />
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{item.progress}%</span>
                </div>
              ) : null}
              {item.status === "error" ? (
                <p role="alert" className="text-xs break-words text-destructive">
                  {item.error}
                </p>
              ) : null}
              {item.status === "done" ? <p className="text-xs text-muted-foreground">{t("uploaded")}</p> : null}
            </div>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{formatBytes(item.file.size)}</span>
            {item.status === "uploading" || item.status === "queued" ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => onCancel?.(item.localId)}>
                {tc("cancel")}
              </Button>
            ) : null}
            {item.status === "error" ? (
              <>
                <Button type="button" size="sm" variant="ghost" onClick={() => onRetry?.(item.localId)}>
                  <RotateCcw className="size-3.5" /> {tc("retry")}
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={tc("removeNamed", { name: item.file.name })}
                  onClick={() => onRemove?.(item.localId)}
                >
                  <X className="size-4" />
                </Button>
              </>
            ) : null}
            {item.status === "done" ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={tc("removeNamed", { name: item.file.name })}
                onClick={() => onRemove?.(item.localId)}
              >
                <X className="size-4" />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
