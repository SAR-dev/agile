"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  confirmAvatarUploadAction,
  removeAvatarAction,
  requestAvatarUploadAction,
  updateLocaleAction,
  updateProfileAction,
  updateProfileDetailsAction,
  updateProjectLandingAction,
  updateThemeAction,
} from "@/app/actions/preferences";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { type ProfileDetails, profileDetailsSchema } from "@/lib/profile/details";
import { THEME_CHOICES, type Theme } from "@/lib/theme";
import { fromDetailsValues, ProfileDetailsFields, toDetailsValues } from "./profile-details-fields";

/** The account screen only needs these fields; no mock types here. */
type ProfileUser = { id: string; name: string; email: string };

const TIMEZONES = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];

function ProfileForm({
  user,
  initialTimezone,
  initialLocale,
  initialTheme,
  initialProjectLanding,
  initialAvatarSrc,
  initialDetails,
}: {
  user: ProfileUser;
  initialTimezone: string;
  initialLocale: string;
  initialTheme: Theme;
  initialProjectLanding: "overview" | "board";
  initialAvatarSrc: string | null;
  initialDetails: ProfileDetails;
}) {
  const router = useRouter();
  const t = useTranslations("account");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const [name, setName] = React.useState(user.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [timezone, setTimezone] = React.useState<string>(initialTimezone);
  const [timezoneError, setTimezoneError] = React.useState<string | null>(null);
  const [locale, setLocale] = React.useState<string>(initialLocale);
  const [theme, setTheme] = React.useState<Theme>(initialTheme);
  const [pending, setPending] = React.useState(false);
  const [avatarSrc, setAvatarSrc] = React.useState<string | null>(initialAvatarSrc);
  const [savedLocale, setSavedLocale] = React.useState<string>(initialLocale);
  const [landing, setLanding] = React.useState<"overview" | "board">(initialProjectLanding);
  const [savedLanding, setSavedLanding] = React.useState<"overview" | "board">(initialProjectLanding);
  const [details, setDetails] = React.useState(() => toDetailsValues(initialDetails));
  const nameRef = React.useRef<HTMLInputElement>(null);

  const changeTheme = async (value: string) => {
    const next = value as Theme;
    setTheme(next);
    const result = await updateThemeAction({ theme: next });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    document.documentElement.dataset.theme = next;
    router.refresh();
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
    // Check the other section before writing anything, so a bad link does not leave the form half saved.
    const parsed = profileDetailsSchema.safeParse(fromDetailsValues(details));
    if (!parsed.success) {
      toast.error(t("detailsInvalid"));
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

      const savedDetails = await updateProfileDetailsAction(parsed.data);
      if (!savedDetails.ok) {
        toast.error(savedDetails.error.fields ? t("detailsInvalid") : savedDetails.error.message);
        return;
      }
      if (landing !== savedLanding) {
        const savedChoice = await updateProjectLandingAction({ landing });
        if (!savedChoice.ok) {
          toast.error(savedChoice.error.message);
          return;
        }
        setSavedLanding(landing);
      }
      // Language goes last: the refresh below then re-renders the page in it.
      if (locale !== savedLocale) {
        const savedChoice = await updateLocaleAction({ locale });
        if (!savedChoice.ok) {
          toast.error(savedChoice.error.message);
          return;
        }
        setSavedLocale(locale);
      }
      toast.success(t("profileSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setPending(false);
    }
  };

  const uploadPhoto = async (file: File) => {
    try {
      const request = await requestAvatarUploadAction({ mimeType: file.type, sizeBytes: file.size });
      if (!request.ok) return { ok: false, message: request.error.message };
      const sent = await fetch(request.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": request.data.contentType },
        body: file,
      });
      if (!sent.ok) return { ok: false, message: t("uploadFailed") };
      const result = await confirmAvatarUploadAction({ storageKey: request.data.storageKey });
      if (!result.ok) return { ok: false, message: result.error.message };
      setAvatarSrc(result.data.avatarUrl);
      toast.success(t("photoUpdated"));
      router.refresh();
      return { ok: true };
    } catch {
      return { ok: false, message: t("uploadFailed") };
    }
  };

  const removePhoto = async () => {
    const result = await removeAvatarAction();
    if (!result.ok) return { ok: false, message: result.error.message };
    setAvatarSrc(null);
    toast.success(t("photoRemoved"));
    router.refresh();
    return { ok: true };
  };

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("photo")}</h2>
        <AvatarUploader user={{ id: user.id, name }} src={avatarSrc} onUpload={uploadPhoto} onRemove={removePhoto} />
      </section>
      <Separator />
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
            <Input id="profile-email" value={user.email} disabled />
            <p className="text-xs text-muted-foreground">{t("emailReadOnly")}</p>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-locale">{t("language")}</Label>
            <Select value={locale} disabled={pending} onValueChange={setLocale}>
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
            <Label htmlFor="profile-theme">{t("theme")}</Label>
            <Select value={theme} disabled={pending} onValueChange={(value) => void changeTheme(value)}>
              <SelectTrigger id="profile-theme">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THEME_CHOICES.map((choice) => (
                  <SelectItem key={choice} value={choice}>
                    {tc(`theme${choice[0].toUpperCase()}${choice.slice(1)}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("themeHint")}</p>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-landing">{t("projectLanding")}</Label>
            <Select value={landing} disabled={pending} onValueChange={(value) => setLanding(value as "overview" | "board")}>
              <SelectTrigger id="profile-landing">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="overview">{t("landingOverview")}</SelectItem>
                <SelectItem value="board">{t("landingBoard")}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("projectLandingHint")}</p>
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
        </section>
        <Separator />
        <ProfileDetailsFields values={details} onChange={setDetails} disabled={pending} />
        <Button type="submit" className="self-start" disabled={pending} aria-busy={pending || undefined}>
          {t("saveDetails")}
        </Button>
      </form>
    </div>
  );
}

export { ProfileForm };
