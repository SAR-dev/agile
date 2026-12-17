"use client";

import { Loader2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Avatar, AvatarFallback, AvatarImage, avatarTint, initials } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AVATAR_TYPES, MAX_AVATAR_BYTES } from "@/lib/profile/avatar";
import { cn } from "@/lib/utils";
import { AvatarCropDialog } from "./avatar-crop-dialog";

/** Callbacks may return `{ ok: false, message }` to show an inline error; anything else counts as success. */
function failureMessage(result: unknown): string | null {
  if (typeof result === "object" && result !== null && "ok" in result && result.ok === false && "message" in result) {
    return typeof result.message === "string" ? result.message : null;
  }
  return null;
}

/**
 * Profile photo control: avatar preview, Upload / Replace, Remove. A picked
 * file opens the round-mask crop dialog first; only the cropped square reaches
 * `onUpload`. Type and size are checked here so obvious mistakes fail fast —
 * the server re-checks both against the stored bytes.
 */
function AvatarUploader({
  user,
  src,
  onUpload,
  onRemove,
  maxBytes = MAX_AVATAR_BYTES,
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
  const [cropFile, setCropFile] = React.useState<File | null>(null);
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

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow picking the same file again after an error
    if (!file) return;
    if (!Object.hasOwn(AVATAR_TYPES, file.type)) {
      setError(t("useImageType"));
      return;
    }
    if (file.size > maxBytes) {
      setError(t("imageTooLarge", { size: Math.round(maxBytes / 1024 / 1024) }));
      return;
    }
    setError(null);
    setCropFile(file);
  };

  return (
    <div data-slot="avatar-uploader" className={cn("flex items-center gap-4", className)}>
      <Avatar className="size-16 shrink-0">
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
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void run("remove", () => onRemove())}>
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
        accept={Object.keys(AVATAR_TYPES).join(",")}
        tabIndex={-1}
        aria-label={t("choosePhoto")}
        aria-describedby={errorId}
        className="sr-only"
        onChange={handleFile}
      />
      {cropFile ? (
        <AvatarCropDialog
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onError={() => {
            setCropFile(null);
            setError(t("useImageType"));
          }}
          onConfirm={(cropped) => {
            setCropFile(null);
            void run("upload", () => onUpload(cropped));
          }}
        />
      ) : null}
    </div>
  );
}

export { AvatarUploader };
