"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateProfileDetailsAction } from "@/app/actions/preferences";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfileDetails } from "@/lib/profile/details";

const split = (value: string, separator: RegExp) =>
  value
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);

export function ProfileDetailsForm({ initial }: { initial: ProfileDetails }) {
  const t = useTranslations("account");
  const [values, setValues] = React.useState({ ...initial, skills: initial.skills.join(", "), links: initial.links.join("\n") });
  const [pending, setPending] = React.useState(false);
  const bind = (key: keyof typeof values) => ({
    id: `profile-${key}`,
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((current) => ({ ...current, [key]: event.target.value })),
  });

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      const result = await updateProfileDetailsAction({
        ...values,
        skills: split(values.skills, /[,、\n]/),
        links: split(values.links, /\s+/),
      });
      if (result.ok) toast.success(t("profileSaved"));
      else toast.error(result.error.fields ? t("detailsInvalid") : result.error.message);
    } finally {
      setPending(false);
    }
  };

  const field = (key: keyof typeof values, control: React.ReactNode) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`profile-${key}`}>{t(key)}</Label>
      {control}
    </div>
  );

  return (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={save}>
      <h2 className="text-base font-semibold">{t("aboutYou")}</h2>
      {field("jobTitle", <Input {...bind("jobTitle")} maxLength={80} />)}
      {field("bio", <Textarea {...bind("bio")} maxLength={500} rows={4} />)}
      {field("team", <Input {...bind("team")} maxLength={80} />)}
      {field("location", <Input {...bind("location")} maxLength={80} />)}
      {field("skills", <Input {...bind("skills")} placeholder={t("skillsHint")} />)}
      {field("links", <Textarea {...bind("links")} placeholder={t("linksHint")} rows={3} />)}
      <Button type="submit" className="self-end" disabled={pending} aria-busy={pending || undefined}>
        {t("saveDetails")}
      </Button>
    </form>
  );
}
