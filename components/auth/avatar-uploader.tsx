"use client";

import { Loader2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Avatar, AvatarFallback, AvatarImage, avatarTint, initials } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** SVG is excluded on purpose: it can carry scripts. The server must re-check type and size (never trust the browser). */
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/** Callbacks may return `{ ok: false, message }` to show an inline error; anything else counts as success. */
function failureMessage(result: unknown): string | null {
  if (typeof result === "object" && result !== null && "ok" in result && result.ok === false && "message" in result) {
    return typeof result.message === "string" ? result.message : null;
  }
  return null;
}

/**
 * Profile photo control: avatar preview, Upload / Replace, Remove. Presentational: the page passes the current `src`
 * and does the actual upload in `onUpload` (return `{ ok: false, message }` to show an inline error).
 * Checks type and size first so obvious mistakes fail fast.
 */
function AvatarUploader({
  user,
  src,
  onUpload,
  onRemove,
  maxBytes = DEFAULT_MAX_BYTES,
  className,
}: {
  user: { id: string; name: string };
  src?: string | null;
  onUpload: (file: File) => unknown;
  onRemove?: () => unknown;
  maxBytes?: number;
  className?: string;
}) {
  const t = useTranslations("account");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState<"upload" | "remove" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const errorId = React.useId();

  const run = async (kind: "upload" | "remove", action: () => unknown) => {
    setBusy(kind);
    setError(null);
    try {
      setError(failureMessage(await action()));
    } catch {
      setError(kind === "upload" ? t("uploadFailed") : t("removeFailed"));
    } finally {
      setBusy(null);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again after an error
    if (!file) return;
    if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
      setError(t("useImageType"));
      return;
    }
    if (file.size > maxBytes) {
      setError(t("imageTooLarge", { size: Math.round(maxBytes / 1024 / 1024) }));
      return;
    }
    void run("upload", () => onUpload(file));
  };

  return (
    <div data-slot="avatar-uploader" className={cn("flex items-center gap-4", className)}>
      <Avatar className="size-16">
        {src ? <AvatarImage src={src} alt={t("avatarAlt", { name: user.name })} /> : null}
        <AvatarFallback className={cn("text-lg", avatarTint(user.id))}>{initials(user.name)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={busy !== null} onClick={() => inputRef.current?.click()}>
            {busy === "upload" ? <Loader2 className="animate-spin" /> : <Upload />}
            {busy === "upload" ? t("uploading") : src ? t("replacePhoto") : t("uploadPhoto")}
          </Button>
          {src && onRemove ? (
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => run("remove", () => onRemove())}>
              {busy === "remove" ? t("removing") : t("remove")}
            </Button>
          ) : null}
        </div>
        <p id={errorId} role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? t("avatarHint", { size: Math.round(maxBytes / 1024 / 1024) })}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        tabIndex={-1}
        aria-label={t("choosePhoto")}
        aria-describedby={errorId}
        className="sr-only"
        onChange={handleFile}
      />
    </div>
  );
}

export { AvatarUploader };
