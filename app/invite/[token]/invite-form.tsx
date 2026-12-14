"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/api";

function InviteForm({ token, email, homeHref }: { token: string; email: string; homeHref: string }) {
  const router = useRouter();
  const t = useTranslations("auth");
  const [name, setName] = React.useState("");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);

  const focusName = () => setTimeout(() => nameRef.current?.focus(), 0);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setNameError(t("nameError"));
      setFormError(null);
      focusName();
      return;
    }
    setPending(true);
    const result = await postJson<{ workspaceId: string; mfaPending: boolean }>("/api/auth/invite", { token, name: trimmed });
    if (!result.ok) {
      setPending(false);
      const fieldError = result.error.fields?.name;
      if (fieldError) {
        setNameError(fieldError);
        setFormError(null);
        focusName();
      } else {
        setNameError(null);
        setFormError(result.error.message);
      }
      return;
    }
    setNameError(null);
    setFormError(null);
    // 2FA-enabled accounts land on the second-factor step with their
    // pending session; everyone else continues into the workspace.
    router.push(result.data.mfaPending ? "/login/2fa" : homeHref);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      {formError ? (
        <p role="alert" className="text-xs text-destructive">
          {formError}
        </p>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor="invite-email">{t("email")}</Label>
        <Input id="invite-email" value={email} readOnly aria-describedby="invite-email-note" />
        <p id="invite-email-note" className="text-xs text-muted-foreground">
          {t("inviteEmailNote")}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="invite-name">{t("yourName")}</Label>
        <Input
          id="invite-name"
          ref={nameRef}
          value={name}
          disabled={pending}
          onChange={(event) => {
            setName(event.target.value);
            setNameError(null);
          }}
          placeholder={t("fullName")}
          maxLength={80}
          required
          autoComplete="name"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "invite-name-error" : undefined}
        />
        <p id="invite-name-error" role={nameError ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {nameError ?? ""}
        </p>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? t("sending") : t("joinWorkspace")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {t.rich("alreadyHaveAccount", {
          a: (chunks: React.ReactNode) => (
            <a className="text-primary underline-offset-4 hover:underline" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>
              {chunks}
            </a>
          ),
        })}
      </p>
    </form>
  );
}

export { InviteForm };
