"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { type DemoRoleOption, DemoRoles } from "@/components/auth/demo-roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/api";
import { stashDemoCode } from "@/lib/client/demo-login-code";

/**
 * The response never reveals whether the address exists: the API returns one generic message.
 * `demoRoles` is set only in demo mode: the role buttons fill the email field, and for a demo account the
 * response also carries the code, which is handed to the code page through sessionStorage.
 */
function LoginForm({ notice, next, demoRoles }: { notice?: string; next?: string | null; demoRoles?: readonly DemoRoleOption[] }) {
  const router = useRouter();
  const t = useTranslations("auth");
  const [email, setEmail] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const emailRef = React.useRef<HTMLInputElement>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const value = email.trim();
    if (!value) return;
    setPending(true);
    const result = await postJson<{ message: string; demoCode?: string }>("/api/auth/login-code", { email: value });
    if (!result.ok) {
      setPending(false);
      setMessage(result.error.code === "rate_limited" ? t("codeRateLimited") : t("codeSendFailed"));
      // Re-enabled after this render; move focus back to the field.
      setTimeout(() => emailRef.current?.focus(), 0);
      return;
    }
    // Success is silent: the code page is the feedback, and showing whether an
    // address exists would defeat the API's generic response.
    if (demoRoles && result.data.demoCode) stashDemoCode(value, result.data.demoCode);
    const target = next ? `&next=${encodeURIComponent(next)}` : "";
    // Clear the busy flag before navigating: the router keeps this page mounted
    // across the demo sign-in, so a pending left behind would come back as a
    // disabled "Sending…" form after the next sign-out.
    setPending(false);
    router.push(`/login/code?email=${encodeURIComponent(value)}${target}`);
  };

  return (
    <div className="flex flex-col gap-5">
      {demoRoles ? (
        <DemoRoles
          roles={demoRoles}
          selectedEmail={email}
          disabled={pending}
          onSelect={(address) => {
            setEmail(address);
            if (message) setMessage(null);
          }}
        />
      ) : null}
      <form className="flex flex-col gap-3" onSubmit={submit}>
        {message ? (
          <p id="login-email-error" role="alert" className="text-xs text-destructive">
            {message}
          </p>
        ) : notice ? (
          <p role="status" className="text-xs text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor="login-email">{t("email")}</Label>
          <Input
            id="login-email"
            ref={emailRef}
            name="email"
            type="email"
            placeholder={t("emailPlaceholder")}
            autoComplete="email"
            required
            disabled={pending}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? "login-email-error" : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (message) setMessage(null);
            }}
          />
        </div>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? t("sending") : t("continue")}
        </Button>
      </form>
    </div>
  );
}

export { LoginForm };
