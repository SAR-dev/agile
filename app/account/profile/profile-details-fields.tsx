"use client";

import { useTranslations } from "next-intl";
import type * as React from "react";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfileDetails } from "@/lib/profile/details";

/** The "About you" inputs as the person types them: lists are one string until saved. */
export type ProfileDetailsValues = Omit<ProfileDetails, "skills" | "links"> & { skills: string; links: string };

const split = (value: string, separator: RegExp) =>
  value
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);

export const toDetailsValues = (details: ProfileDetails): ProfileDetailsValues => ({
  ...details,
  skills: details.skills.join(", "),
  links: details.links.join("\n"),
});

export const fromDetailsValues = (values: ProfileDetailsValues): ProfileDetails => ({
  ...values,
  skills: split(values.skills, /[,、\n]/),
  links: split(values.links, /\s+/),
});

/** Controlled fields only; the surrounding profile form owns saving. */
export function ProfileDetailsFields({
  values,
  onChange,
  disabled,
}: {
  values: ProfileDetailsValues;
  onChange: (values: ProfileDetailsValues) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("account");
  const bind = (key: keyof ProfileDetailsValues) => ({
    id: `profile-${key}`,
    value: values[key],
    disabled,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...values, [key]: event.target.value }),
  });
  const field = (key: keyof ProfileDetailsValues, control: React.ReactNode) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`profile-${key}`}>{t(key)}</Label>
      {control}
    </div>
  );

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t("aboutYou")}</h2>
      {field(
        "jobTitle",
        <div className="flex flex-col gap-1">
          <Input {...bind("jobTitle")} disabled aria-describedby="profile-jobTitle-hint" />
          <p id="profile-jobTitle-hint" className="text-xs text-muted-foreground">
            {t("jobTitleAdminHint")}
          </p>
        </div>,
      )}
      {field("bio", <Textarea {...bind("bio")} maxLength={500} rows={4} />)}
      {field("team", <Input {...bind("team")} maxLength={80} />)}
      {field("location", <Input {...bind("location")} maxLength={80} />)}
      {field("skills", <Input {...bind("skills")} placeholder={t("skillsHint")} />)}
      {field("links", <Textarea {...bind("links")} placeholder={t("linksHint")} rows={3} />)}
    </section>
  );
}
