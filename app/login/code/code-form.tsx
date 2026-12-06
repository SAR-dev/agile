"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { ResendButton } from "@/components/ui/resend-button";

/** Prototype only. The real code is checked on the server; every failure looks the same. */
const DEMO_CODE = "123456";

function CodeForm({ email }: { email: string }) {
  const router = useRouter();
  const [code, setCode] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const [locked, setLocked] = React.useState(false);
  const attempts = React.useRef(0);

  const complete = (value: string) => {
    if (locked) return;
    attempts.current += 1;
    if (value === DEMO_CODE) {
      setInvalid(false);
      router.push("/login/2fa");
      return;
    }
    setInvalid(true);
    if (attempts.current >= 5) setLocked(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <OtpInput
          aria-label={`Sign-in code for ${email}`}
          aria-describedby="login-code-error"
          invalid={invalid}
          disabled={locked}
          value={code}
          onValueChange={(value) => {
            setCode(value);
            setInvalid(false);
          }}
          onComplete={complete}
        />
        <p id="login-code-error" role={invalid || locked ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
          {locked ? "Too many attempts. Ask for a new code." : invalid ? "That code is not valid or has expired." : ""}
        </p>
        <p className="text-xs text-muted-foreground">Prototype: enter 123456 to continue.</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ResendButton onResend={() => toast.success("We sent a new code")} cooldownSeconds={60} />
        <Button variant="link" asChild>
          <a href="/login">Use a different email</a>
        </Button>
      </div>
    </div>
  );
}

export { CodeForm };
