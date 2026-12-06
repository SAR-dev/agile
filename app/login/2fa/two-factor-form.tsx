"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { postJson } from "@/lib/client/api";

function TwoFactorForm({ homeHref }: { homeHref: string }) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"totp" | "recovery">("totp");
  const [code, setCode] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const [recovered, setRecovered] = React.useState(false);

  const verifyTotp = async (value: string) => {
    const result = await postJson<{ ok: true }>("/api/auth/2fa/verify", { code: value });
    if (result.ok) {
      setInvalid(false);
      router.push(homeHref);
    } else {
      setInvalid(true);
    }
  };

  const submitRecovery = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = code.trim();
    const result = await postJson<{ ok: true }>("/api/auth/recovery-code", { code: value });
    if (result.ok) {
      setInvalid(false);
      setRecovered(true);
    } else {
      setInvalid(true);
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
            <AlertTitle>Recovery code accepted</AlertTitle>
            <AlertDescription>
              That code works once. Regenerate your recovery codes in{" "}
              <a className="text-primary underline-offset-4 hover:underline" href="/account/security">
                Account &gt; Security
              </a>
              .
            </AlertDescription>
          </div>
        </Alert>
      ) : mode === "totp" ? (
        <OtpInput
          aria-label="Authenticator code"
          aria-describedby="two-factor-error"
          invalid={invalid}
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
            <Label htmlFor="recovery-code">Recovery code</Label>
            <Input
              id="recovery-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                setInvalid(false);
              }}
              placeholder="10-character code"
              autoComplete="one-time-code"
              spellCheck={false}
              required
              aria-invalid={invalid || undefined}
              aria-describedby="two-factor-error"
            />
          </div>
          <Button type="submit">Verify recovery code</Button>
        </form>
      )}
      <p id="two-factor-error" role={invalid ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
        {invalid ? "That code wasn't valid. Check it and try again." : ""}
      </p>
      <Button type="button" variant="link" onClick={switchMode} className="self-start">
        {mode === "totp" ? "Use a recovery code" : "Use an authenticator code"}
      </Button>
    </div>
  );
}

export { TwoFactorForm };
