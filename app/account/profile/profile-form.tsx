"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { updateLocaleAction, updateProfileAction } from "@/app/actions/preferences";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

/** The account screen only needs these fields; no mock types here. */
type ProfileUser = { id: string; name: string; email: string };

const TIMEZONES = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "Asia/Tokyo"] as const;

function ProfileForm({ user, initialTimezone, initialLocale }: { user: ProfileUser; initialTimezone: string; initialLocale: string }) {
  const router = useRouter();
  const [name, setName] = React.useState(user.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [timezone, setTimezone] = React.useState<string>(initialTimezone);
  const [locale, setLocale] = React.useState<string>(initialLocale);
  const [src, setSrc] = React.useState<string | null>(null);

  const changeLocale = async (value: string) => {
    setLocale(value);
    const result = await updateLocaleAction({ locale: value });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    router.refresh();
    toast.success("Language saved");
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setNameError("Enter your name (1–80 characters).");
      return;
    }
    const result = await updateProfileAction({ name: trimmed, timezone });
    if (!result.ok) {
      setNameError(result.error.fields?.name ?? result.error.message);
      return;
    }
    setNameError(null);
    setName(result.data.name);
    toast.success("Profile saved");
  };

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <form className="flex flex-col gap-5" onSubmit={save}>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Photo</h2>
          <AvatarUploader
            user={{ id: user.id, name }}
            src={src}
            onUpload={(file) => {
              const next = URL.createObjectURL(file);
              setSrc((old) => {
                if (old) URL.revokeObjectURL(old);
                return next;
              });
              toast.success("Photo updated in this prototype");
              return { ok: true };
            }}
            onRemove={() => {
              setSrc(null);
              toast.success("Photo removed in this prototype");
              return { ok: true };
            }}
          />
        </section>

        <Separator />

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Details</h2>
          <div className="grid gap-1.5">
            <Label htmlFor="profile-name">Name</Label>
            <Input
              id="profile-name"
              value={name}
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
            <Label htmlFor="profile-email">Email</Label>
            <Input id="profile-email" value={user.email} readOnly />
            <p className="text-xs text-muted-foreground">Your email address cannot be changed here.</p>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-locale">Language</Label>
            <Select value={locale} onValueChange={changeLocale}>
              <SelectTrigger id="profile-locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="ja">日本語</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor="profile-timezone">Timezone</Label>
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger id="profile-timezone">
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
          </div>
          <div className="flex justify-end">
            <Button type="submit">Save profile</Button>
          </div>
        </section>
      </form>
    </div>
  );
}

export { ProfileForm };
