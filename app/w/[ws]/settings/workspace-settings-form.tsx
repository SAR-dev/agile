"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useRef, useState } from "react";
import { toast } from "sonner";
import {
  confirmWorkspaceIconUploadAction,
  requestWorkspaceIconUploadAction,
  setWorkspaceIconAction,
  updateWorkspaceSettingsAction,
} from "@/app/actions/workspaces";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import { MAX_PROJECT_ICON_BYTES, PROJECT_ICON_TYPES, type ProjectIconPreset, presetOf } from "@/lib/projects/icons";

const formatLimit = (maxBytes: number) =>
  maxBytes >= 1024 * 1024 ? `${Math.round((maxBytes / (1024 * 1024)) * 100) / 100} MB` : `${Math.round(maxBytes / 1024)} KB`;

/** Owner-editable workspace name and icon; members see the same fields read-only. */
export function WorkspaceSettingsForm({
  workspaceId,
  slug,
  name,
  iconKey,
  maxIconBytes = MAX_PROJECT_ICON_BYTES,
  readOnly,
}: {
  workspaceId: string;
  slug: string;
  name: string;
  iconKey: string | null;
  maxIconBytes?: number;
  readOnly: boolean;
}) {
  const t = useTranslations("workspace");
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [icon, setIcon] = useState<string | null>(iconKey);
  const [pending, setPending] = useState(false);
  const [iconBusy, setIconBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const limit = formatLimit(maxIconBytes);

  /** Icon edits apply immediately (they own storage), unlike the name below. */
  const choose = async (preset: ProjectIconPreset | null) => {
    if (iconBusy) return;
    setIconBusy(true);
    try {
      const result = await setWorkspaceIconAction({ workspaceId, preset });
      if (!result.ok) return void toast.error(result.error.message);
      setIcon(result.data.iconKey);
      toast.success(t("iconSaved"));
      router.refresh();
    } finally {
      setIconBusy(false);
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!Object.hasOwn(PROJECT_ICON_TYPES, file.type) || file.size > maxIconBytes) {
      toast.error(t("iconRules", { limit }));
      return;
    }
    setIconBusy(true);
    try {
      const request = await requestWorkspaceIconUploadAction({ workspaceId, mimeType: file.type, sizeBytes: file.size });
      if (!request.ok) return void toast.error(request.error.message);
      const sent = await fetch(request.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": request.data.contentType },
        body: file,
      });
      if (!sent.ok) return void toast.error(t("iconUploadFailed"));
      const result = await confirmWorkspaceIconUploadAction({ workspaceId, storageKey: request.data.storageKey });
      if (!result.ok) return void toast.error(result.error.message);
      setIcon(result.data.iconKey);
      toast.success(t("iconSaved"));
      router.refresh();
    } catch {
      toast.error(t("iconUploadFailed"));
    } finally {
      setIconBusy(false);
    }
  };

  const save = async () => {
    if (pending) return;
    setPending(true);
    try {
      // The icon is saved by its own actions; this form only renames.
      const result = await updateWorkspaceSettingsAction({ slug, name: value.trim() });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setValue(result.data.name);
      toast.success(t("settingsSaved"));
      // The rail tile comes from the layout, so re-read it.
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-3 sm:col-span-2">
        <div className="flex items-center gap-3">
          <WorkspaceIcon
            workspaceId={workspaceId}
            initials={value.trim().slice(0, 2).toUpperCase()}
            iconKey={icon}
            className="size-10 text-base"
          />
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{t("workspaceIcon")}</span>
            <span className="text-xs text-muted-foreground">{t("workspaceIconHint")}</span>
          </span>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileInput} type="file" accept={Object.keys(PROJECT_ICON_TYPES).join(",")} hidden onChange={upload} />
            <Button type="button" variant="secondary" size="sm" disabled={iconBusy || pending} onClick={() => fileInput.current?.click()}>
              {t("uploadIcon")}
            </Button>
            <IconPresetGrid value={presetOf(icon)} onSelect={(preset) => void choose(preset)} disabled={iconBusy || pending} />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void choose(null)}
              disabled={iconBusy || pending || icon === null}
            >
              {t("iconUseInitials")}
            </Button>
            <span className="w-full text-xs text-muted-foreground">{t("iconRules", { limit })}</span>
          </div>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="workspace-name">{t("workspaceName")}</Label>
        <Input
          id="workspace-name"
          value={value}
          readOnly={readOnly}
          disabled={pending}
          maxLength={80}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="workspace-slug">{t("slug")}</Label>
        <Input id="workspace-slug" value={slug} readOnly />
      </div>
      {!readOnly ? (
        <div className="flex justify-end sm:col-span-2">
          <Button type="button" onClick={() => void save()} disabled={pending || !value.trim()}>
            {t("saveChanges")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
