"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateSpaceAction } from "@/app/actions/wiki-spaces";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";

const FIELD_IDS: Record<string, string> = {
  name: "settings-name",
  icon: "settings-icon",
  description: "settings-description",
  defaultAccess: "settings-access",
};

type SpaceGeneralSettingsProps = {
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  description: string;
  icon: string;
  defaultAccess: "none" | "view" | "edit";
  canManage: boolean;
};

export function SpaceGeneralSettings(props: SpaceGeneralSettingsProps) {
  const { workspaceId, spaceKey, canManage } = props;
  const router = useRouter();
  const t = useTranslations("spaceSettings");
  const tw = useTranslations("wiki");
  const tn = useTranslations("nav");
  const terr = useTranslations("errors");
  const [name, setName] = React.useState(props.spaceName);
  const [description, setDescription] = React.useState(props.description);
  const [icon, setIcon] = React.useState(props.icon);
  const [access, setAccess] = React.useState(props.defaultAccess);
  const [saving, setSaving] = React.useState(false);
  const [generalErrors, setGeneralErrors] = React.useState<Record<string, string>>({});

  const saveGeneral = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const result = await updateSpaceAction({
        workspaceId,
        spaceKey,
        name: name.trim(),
        description: description.trim() || null,
        icon: icon.trim() || null,
        defaultAccess: access,
      });
      if (!result.ok) {
        const fields = result.error?.fields ?? {};
        setGeneralErrors(fields);
        if (Object.keys(fields).length === 0) {
          toast.error(result.error?.message ?? terr("internal"));
        } else {
          setTimeout(() => focusFirstInvalidField(fields, FIELD_IDS), 0);
        }
        return;
      }
      setGeneralErrors({});
      toast.success(t("settingsSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">{tn("general")}</h2>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveGeneral(event)}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="settings-name">{t("name")}</Label>
          <Input
            id="settings-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setGeneralErrors((prev) => ({ ...prev, name: "" }));
            }}
            disabled={!canManage || saving}
            aria-invalid={generalErrors.name ? true : undefined}
            aria-describedby={generalErrors.name ? "settings-name-error" : undefined}
          />
          <p id="settings-name-error" role={generalErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {generalErrors.name ?? ""}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="settings-key">{t("key")}</Label>
          <Input id="settings-key" value={spaceKey} readOnly disabled />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="settings-icon">{t("icon")}</Label>
          <Input
            id="settings-icon"
            value={icon}
            onChange={(event) => {
              setIcon(event.target.value);
              setGeneralErrors((prev) => ({ ...prev, icon: "" }));
            }}
            disabled={!canManage || saving}
            aria-invalid={generalErrors.icon ? true : undefined}
            aria-describedby={generalErrors.icon ? "settings-icon-error" : undefined}
            maxLength={4}
          />
          <p id="settings-icon-error" role={generalErrors.icon ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {generalErrors.icon ?? ""}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="settings-access">{t("defaultAccess")}</Label>
          <Select
            value={access}
            onValueChange={(value) => {
              setAccess(value === "none" || value === "view" || value === "edit" ? value : "view");
              setGeneralErrors((prev) => ({ ...prev, defaultAccess: "" }));
            }}
            disabled={!canManage || saving}
          >
            <SelectTrigger
              id="settings-access"
              aria-invalid={generalErrors.defaultAccess ? true : undefined}
              aria-describedby={generalErrors.defaultAccess ? "settings-access-error" : undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("noAccess")}</SelectItem>
              <SelectItem value="view">{tw("spaceRoleView")}</SelectItem>
              <SelectItem value="edit">{tw("spaceRoleEdit")}</SelectItem>
            </SelectContent>
          </Select>
          <p
            id="settings-access-error"
            role={generalErrors.defaultAccess ? "alert" : undefined}
            className="min-h-4 text-xs text-destructive"
          >
            {generalErrors.defaultAccess ?? ""}
          </p>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="settings-description">{t("description")}</Label>
          <Textarea
            id="settings-description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setGeneralErrors((prev) => ({ ...prev, description: "" }));
            }}
            disabled={!canManage || saving}
            aria-invalid={generalErrors.description ? true : undefined}
            aria-describedby={generalErrors.description ? "settings-description-error" : undefined}
          />
          <p
            id="settings-description-error"
            role={generalErrors.description ? "alert" : undefined}
            className="min-h-4 text-xs text-destructive"
          >
            {generalErrors.description ?? ""}
          </p>
        </div>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" disabled={!canManage || saving}>
            {saving ? tw("saving") : t("saveChanges")}
          </Button>
        </div>
      </form>
    </section>
  );
}
