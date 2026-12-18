"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { updateWorkspaceSettingsAction } from "@/app/actions/workspaces";
import { IconPresetGrid } from "@/components/projects/icon-preset-grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkspaceIcon } from "@/components/workspaces/workspace-icon";
import { presetOf } from "@/lib/projects/icons";

/** Owner-editable workspace name and icon; members see the same fields read-only. */
export function WorkspaceSettingsForm({
  slug,
  name,
  iconKey,
  readOnly,
}: {
  slug: string;
  name: string;
  iconKey: string | null;
  readOnly: boolean;
}) {
  const t = useTranslations("workspace");
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [icon, setIcon] = useState<string | null>(iconKey);
  const [pending, setPending] = useState(false);

  const save = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await updateWorkspaceSettingsAction({ slug, name: value.trim(), iconKey: icon });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setValue(result.data.name);
      setIcon(result.data.iconKey);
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
          <WorkspaceIcon initials={value.trim().slice(0, 2).toUpperCase()} iconKey={icon} className="size-10 text-base" />
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{t("workspaceIcon")}</span>
            <span className="text-xs text-muted-foreground">{t("workspaceIconHint")}</span>
          </span>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <IconPresetGrid value={presetOf(icon)} onSelect={(preset) => setIcon(`preset:${preset}`)} disabled={pending} />
            <Button type="button" variant="ghost" size="sm" onClick={() => setIcon(null)} disabled={pending || icon === null}>
              {t("iconUseInitials")}
            </Button>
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
        <div className="sm:col-span-2 flex justify-end">
          <Button type="button" onClick={() => void save()} disabled={pending || !value.trim()}>
            {t("saveChanges")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
