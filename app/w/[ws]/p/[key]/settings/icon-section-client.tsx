"use client";

import { useTranslations } from "next-intl";
import { type ChangeEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { confirmIconUploadAction, requestIconUploadAction, setProjectIconAction } from "@/app/actions/projects";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { ProjectIcon } from "@/components/projects/project-icon";
import { Section } from "@/components/system/section";
import { Button } from "@/components/ui/button";
import {
  MAX_PROJECT_ICON_BYTES,
  PROJECT_ICON_TYPES,
  PROJECT_ICONS_CHANGED,
  type ProjectIconData,
  type ProjectIconPreset,
  presetOf,
} from "@/lib/projects/icons";

type Props = { workspaceId: string; project: ProjectIconData; canManage: boolean; maxBytes?: number };

const formatLimit = (maxBytes: number) =>
  maxBytes >= 1024 * 1024 ? `${Math.round((maxBytes / (1024 * 1024)) * 100) / 100} MB` : `${Math.round(maxBytes / 1024)} KB`;

export function ProjectIconSection({ workspaceId, project, canManage, maxBytes = MAX_PROJECT_ICON_BYTES }: Props) {
  const t = useTranslations("projectSettings");
  const limit = formatLimit(maxBytes);
  const [iconKey, setIconKey] = useState(project.iconKey);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const scope = { workspaceId, key: project.projectKey };

  const applied = (next: string | null) => {
    setIconKey(next);
    window.dispatchEvent(new Event(PROJECT_ICONS_CHANGED));
    toast.success(next ? t("iconSaved") : t("iconRemoved"));
  };

  const choose = async (preset: ProjectIconPreset | null) => {
    setBusy(true);
    try {
      const result = await setProjectIconAction({ ...scope, preset });
      if (result.ok) applied(result.data.iconKey);
      else toast.error(result.error.message);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!Object.hasOwn(PROJECT_ICON_TYPES, file.type) || file.size > maxBytes) {
      toast.error(t("iconRules", { limit }));
      return;
    }
    setBusy(true);
    try {
      const request = await requestIconUploadAction({ ...scope, mimeType: file.type, sizeBytes: file.size });
      if (!request.ok) return void toast.error(request.error.message);
      const sent = await fetch(request.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": request.data.contentType },
        body: file,
      });
      if (!sent.ok) return void toast.error(t("iconUploadFailed"));
      const result = await confirmIconUploadAction({ ...scope, storageKey: request.data.storageKey });
      if (result.ok) applied(result.data.iconKey);
      else toast.error(result.error.message);
    } catch {
      toast.error(t("iconUploadFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      className="max-w-2xl gap-3 rounded-lg border border-border bg-card p-4"
      titleClassName="text-base font-semibold"
      title={t("icon")}
      description={t("iconRules", { limit })}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ProjectIcon {...project} iconKey={iconKey} className="size-10" />
        {canManage ? (
          <>
            <input ref={fileInput} type="file" accept={Object.keys(PROJECT_ICON_TYPES).join(",")} hidden onChange={upload} />
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
              {t("uploadIcon")}
            </Button>
            {iconKey ? (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void choose(null)}>
                {t("removeIcon")}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {canManage ? <IconPresetGrid value={presetOf(iconKey)} disabled={busy} onSelect={(preset) => void choose(preset)} /> : null}
    </Section>
  );
}
