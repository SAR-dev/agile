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
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError(t("nameError"));
      return;
    }
    setPending(true);
    const result = await postJson<{ workspaceId: string; mfaPending: boolean }>("/api/auth/invite", { token, name: trimmed });
    if (!result.ok) {
      setPending(false);
      setError(result.error.message);
      return;
    }
    setError(null);
    // 2FA-enabled accounts land on the second-factor step with their
    // pending session; everyone else continues into the workspace.
    router.push(result.data.mfaPending ? "/login/2fa" : homeHref);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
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
          value={name}
          disabled={pending}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          placeholder={t("fullName")}
          maxLength={80}
          required
          autoComplete="name"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "invite-name-error" : undefined}
        />
        <p id="invite-name-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {error ?? ""}
        </p>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("joinWorkspace")}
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
