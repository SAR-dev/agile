"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateLocaleAction, updateProfileAction } from "@/app/actions/preferences";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** The account screen only needs these fields; no mock types here. */
type ProfileUser = { id: string; name: string; email: string };

const TIMEZONES = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "Asia/Tokyo"] as const;

function ProfileForm({ user, initialTimezone, initialLocale }: { user: ProfileUser; initialTimezone: string; initialLocale: string }) {
  const router = useRouter();
  const t = useTranslations("account");
  const tc = useTranslations("common");
  const [name, setName] = React.useState(user.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [timezone, setTimezone] = React.useState<string>(initialTimezone);
  const [timezoneError, setTimezoneError] = React.useState<string | null>(null);
  const [locale, setLocale] = React.useState<string>(initialLocale);
  const [pending, setPending] = React.useState(false);
  const [localePending, setLocalePending] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);

  const changeLocale = async (value: string) => {
    if (localePending || pending) return;
    const previous = locale;
    setLocale(value);
    setLocalePending(true);
    try {
      const result = await updateLocaleAction({ locale: value });
      if (!result.ok) {
        setLocale(previous);
        toast.error(result.error.message);
        return;
      }
      router.refresh();
      toast.success(t("languageSaved"));
    } finally {
      setLocalePending(false);
    }
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setNameError(t("nameError"));
      setTimeout(() => nameRef.current?.focus(), 0);
      return;
    }
    setPending(true);
    try {
      const result = await updateProfileAction({ name: trimmed, timezone });
      if (!result.ok) {
        const fields = result.error.fields ?? {};
        setNameError(fields.name ?? null);
        setTimezoneError(fields.timezone ?? null);
        if (!fields.name && !fields.timezone) {
          toast.error(result.error.message);
        } else {
          const firstInvalidId = fields.name ? "profile-name" : "profile-timezone";
          setTimeout(() => document.getElementById(firstInvalidId)?.focus(), 0);
        }
        return;
      }
      setNameError(null);
      setTimezoneError(null);
      setName(result.data.name);
      toast.success(t("profileSaved"));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <form className="flex flex-col gap-5" onSubmit={save}>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("details")}</h2>
          <div className="grid gap-1.5">
            <Label htmlFor="profile-name">{t("name")}</Label>
            <Input
              id="profile-name"
              ref={nameRef}
              value={name}
              disabled={pending}
              maxLength={80}
              required
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "profile-name-error" : undefined}
            />
            <p id="profile-name-error" role={nameError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {nameError ?? ""}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="profile-email">{t("email")}</Label>
            <Input id="profile-email" value={user.email} readOnly />
            <p className="text-xs text-muted-foreground">{t("emailReadOnly")}</p>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-locale">{t("language")}</Label>
            <Select value={locale} disabled={localePending || pending} onValueChange={changeLocale}>
              <SelectTrigger id="profile-locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{tc("languages.en")}</SelectItem>
                <SelectItem value="ja">{tc("languages.ja")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-timezone">{t("timezone")}</Label>
            <Select
              value={timezone}
              disabled={pending}
              onValueChange={(value) => {
                setTimezone(value);
                setTimezoneError(null);
              }}
            >
              <SelectTrigger
                id="profile-timezone"
                aria-invalid={timezoneError ? true : undefined}
                aria-describedby={timezoneError ? "profile-timezone-error" : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id="profile-timezone-error" role={timezoneError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
              {timezoneError ?? ""}
            </p>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              {t("saveProfile")}
            </Button>
          </div>
        </section>
      </form>
    </div>
  );
}

export { ProfileForm };
