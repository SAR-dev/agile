"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { ResendButton } from "@/components/ui/resend-button";
import { postJson } from "@/lib/client/api";
import { takeDemoCode } from "@/lib/client/demo-login-code";

/** In demo mode the code the login form stashed is filled in once; the person then presses Sign in. */
function CodeForm({ email, next, demo = false }: { email: string; next?: string | null; demo?: boolean }) {
  const router = useRouter();
  const t = useTranslations("auth");
  const [code, setCode] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const [locked, setLocked] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [prefilled, setPrefilled] = React.useState(false);

  React.useEffect(() => {
    if (!demo) return;
    const stored = takeDemoCode(email);
    if (!stored) return;
    setCode(stored);
    setPrefilled(true);
  }, [demo, email]);

  const complete = async (value: string) => {
    if (locked || pending) return;
    setPending(true);
    const result = await postJson<{ mfaRequired: boolean; homePath?: string }>("/api/auth/verify-code", { email, code: value });
    if (!result.ok) {
      setPending(false);
      setInvalid(true);
      const rateLimited = result.error.code === "rate_limited";
      setLocked(rateLimited);
      // Remounting re-runs the OTP auto-focus (boxes drop focus while disabled).
      if (!rateLimited) setAttempt((current) => current + 1);
      return;
    }
    setInvalid(false);
    const target = next ? `?next=${encodeURIComponent(next)}` : "";
    // Clear the busy flag before navigating: this form stays mounted across the
    // demo sign-in, so a pending left behind would return as a disabled
    // "Signing you in…" button on the next visit.
    setPending(false);
    router.push(result.data.mfaRequired ? `/login/2fa${target}` : (next ?? result.data.homePath ?? "/w"));
  };

  const resend = async () => {
    const result = await postJson<{ message: string }>("/api/auth/resend", { email });
    toast[result.ok ? "success" : "error"](result.ok ? result.data.message : t("resendFailed"));
    // Returning false tells ResendButton to skip the 60s cooldown, so a
    // failed send can be retried immediately.
    return result.ok ? undefined : false;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <OtpInput
          key={attempt}
          autoFocus
          aria-label={t("signInCodeFor", { email })}
          aria-describedby="login-code-error"
          invalid={invalid}
          disabled={locked || pending}
          value={code}
          onValueChange={(value) => {
            setCode(value);
            setInvalid(false);
          }}
          onComplete={complete}
        />
        {prefilled && code.length === 6 ? (
          <>
            <p className="text-xs text-muted-foreground">{t("demoCodeFilled")}</p>
            <Button type="button" className="w-full" disabled={locked || pending} onClick={() => complete(code)}>
              {pending ? t("signingYouIn") : t("signIn")}
            </Button>
          </>
        ) : null}
        <p id="login-code-error" role={invalid || locked ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {locked ? t("codeLocked") : invalid ? t("codeInvalid") : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ResendButton onResend={resend} cooldownSeconds={60} label={t("resendCode")} />
        <Button variant="link" asChild>
          <Link href="/login">{t("differentEmail")}</Link>
        </Button>
      </div>
    </div>
  );
}

export { CodeForm };
