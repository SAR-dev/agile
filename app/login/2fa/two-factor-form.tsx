"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { postJson } from "@/lib/client/api";

function TwoFactorForm({ homeHref }: { homeHref: string }) {
  const router = useRouter();
  const t = useTranslations("auth");
  const [mode, setMode] = React.useState<"totp" | "recovery">("totp");
  const [code, setCode] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [locked, setLocked] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [recovered, setRecovered] = React.useState(false);
  const recoveryRef = React.useRef<HTMLInputElement>(null);

  const handleFailure = (errorCode: string | undefined) => {
    setPending(false);
    setInvalid(true);
    const rateLimited = errorCode === "rate_limited";
    setLocked(rateLimited);
    if (!rateLimited) {
      setAttempt((current) => current + 1);
      setTimeout(() => recoveryRef.current?.focus(), 0);
    }
  };

  const verifyTotp = async (value: string) => {
    if (pending || locked) return;
    setPending(true);
    const result = await postJson<{ ok: true }>("/api/auth/2fa/verify", { code: value });
    if (result.ok) {
      setInvalid(false);
      router.push(homeHref);
    } else {
      handleFailure(result.error.code);
    }
  };

  const submitRecovery = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || locked) return;
    const value = code.trim();
    setPending(true);
    const result = await postJson<{ ok: true }>("/api/auth/recovery-code", { code: value });
    if (result.ok) {
      setPending(false);
      setInvalid(false);
      setRecovered(true);
    } else {
      handleFailure(result.error.code);
    }
  };

  const switchMode = () => {
    setMode((current) => (current === "totp" ? "recovery" : "totp"));
    setCode("");
    setInvalid(false);
    setRecovered(false);
  };

  return (
    <div className="flex flex-col gap-3">
      {recovered ? (
        <Alert>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <AlertTitle>{t("recoveryAccepted")}</AlertTitle>
            <AlertDescription>
              {t.rich("recoveryAcceptedBody", {
                a: (chunks: React.ReactNode) => (
                  <a className="text-primary underline-offset-4 hover:underline" href="/account/security">
                    {chunks}
                  </a>
                ),
              })}
            </AlertDescription>
          </div>
        </Alert>
      ) : mode === "totp" ? (
        <OtpInput
          key={attempt}
          autoFocus
          aria-label={t("authenticatorCode")}
          aria-describedby="two-factor-error"
          invalid={invalid}
          disabled={pending || locked}
          value={code}
          onValueChange={(value) => {
            setCode(value);
            setInvalid(false);
          }}
          onComplete={verifyTotp}
        />
      ) : (
        <form className="flex flex-col gap-2" onSubmit={submitRecovery}>
          <div className="grid gap-1.5">
            <Label htmlFor="recovery-code">{t("recoveryCode")}</Label>
            <Input
              id="recovery-code"
              ref={recoveryRef}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setInvalid(false);
              }}
              placeholder={t("recoveryPlaceholder")}
              autoComplete="one-time-code"
              spellCheck={false}
              required
              disabled={pending || locked}
              aria-invalid={invalid || undefined}
              aria-describedby="two-factor-error"
            />
          </div>
          <Button type="submit" disabled={pending || locked} aria-busy={pending || undefined}>
            {pending ? t("sending") : t("verifyRecovery")}
          </Button>
        </form>
      )}
      <p id="two-factor-error" role={invalid ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
        {invalid ? (locked ? t("codeLocked") : t("codeNotValid")) : ""}
      </p>
      <Button type="button" variant="link" onClick={switchMode} disabled={pending || locked} className="self-start">
        {mode === "totp" ? t("useRecovery") : t("useAuthenticator")}
      </Button>
    </div>
  );
}

export { TwoFactorForm };
