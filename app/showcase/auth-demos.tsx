"use client";

import * as React from "react";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { AvatarUploader } from "@/components/auth/avatar-uploader";
import { QrCodeBox } from "@/components/auth/qr-code-box";
import { RecoveryCodes } from "@/components/auth/recovery-codes";
import { type SessionInfo, SessionsTable } from "@/components/auth/sessions-table";
import { TWO_FACTOR_STEPS, TwoFactorStepper } from "@/components/auth/two-factor-stepper";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { ResendButton } from "@/components/ui/resend-button";
import { Section } from "./section";

const APP_NAME = "Workspace";

/** Demo-only placeholder that looks like a QR code. It is NOT scannable; the real one comes from the server. */
function FakeQr() {
  const size = 25;
  const finder = (x: number, y: number) => {
    const inBox = (ox: number, oy: number) => x >= ox && x < ox + 7 && y >= oy && y < oy + 7;
    const edge = (ox: number, oy: number) => {
      const dx = x - ox;
      const dy = y - oy;
      return dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
    };
    for (const [ox, oy] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ] as const) {
      if (inBox(ox, oy)) return edge(ox, oy);
    }
    return null;
  };
  const cells: React.ReactElement[] = [];
  let seed = 7;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const on = finder(x, y) ?? seed % 3 === 0;
      if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
    }
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      {cells}
    </svg>
  );
}

function LoginCodeDemo() {
  const [invalid, setInvalid] = React.useState(false);
  const [code, setCode] = React.useState("");

  const verify = (value: string) => {
    // Demo only. The real check happens on the server and the message stays generic.
    if (value === "123456") {
      toast.success("Code accepted");
      setInvalid(false);
    } else {
      setInvalid(true);
    }
  };

  return (
    <div className="flex justify-center rounded-lg border border-dashed border-border-strong bg-background p-6">
      <AuthCard
        appName={APP_NAME}
        title="Check your email"
        description={
          <>
            Enter the 6-digit code we sent to <span className="font-medium text-foreground">ana@example.com</span>.
          </>
        }
        footer="Access is by invitation only"
      >
        <div className="flex flex-col gap-2">
          <OtpInput
            autoFocus={false}
            aria-label="Sign-in code"
            aria-describedby="demo-code-error"
            invalid={invalid}
            value={code}
            onValueChange={(v) => {
              setCode(v);
              setInvalid(false);
            }}
            onComplete={verify}
          />
          <p id="demo-code-error" role={invalid ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {invalid ? "That code is not valid or has expired." : ""}
          </p>
          <p className="text-xs text-muted-foreground">Demo: type 123456, or paste any 6 digits.</p>
        </div>
        <div className="flex items-center justify-between">
          <ResendButton onResend={() => toast.success("New code sent")} cooldownSeconds={10} />
          <Button variant="link" type="button">
            Use a different email
          </Button>
        </div>
      </AuthCard>
    </div>
  );
}

function TwoFactorDemo() {
  const [index, setIndex] = React.useState(0);
  const [saved, setSaved] = React.useState(false);
  const step = TWO_FACTOR_STEPS[index].id;

  return (
    <div className="flex max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <TwoFactorStepper step={step} />
      {step === "scan" ? (
        <>
          <p className="text-sm text-muted-foreground">Scan the QR code with your authenticator app.</p>
          <QrCodeBox secret="JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP" alt="QR code (demo, not scannable)">
            <FakeQr />
          </QrCodeBox>
        </>
      ) : null}
      {step === "confirm" ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Enter the 6-digit code from your app to confirm.</p>
          <OtpInput aria-label="Authenticator code" />
        </div>
      ) : null}
      {step === "save" ? (
        <>
          <p className="text-sm text-muted-foreground">Two-factor is on. Save your recovery codes.</p>
          <RecoveryCodes
            appName={APP_NAME}
            codes={[
              "K7M2X9QWPA",
              "R4TH8ZLNVC",
              "B3YD6FGJ2E",
              "M9XQ5WKA7S",
              "P2LC8VNH4D",
              "T6JR3ZBY9F",
              "W5GN7QXE2K",
              "H8DA4MCU6V",
              "Z3FK9PLS5R",
              "C7VB2YTJ8N",
            ]}
          />
          <div className="flex items-center gap-2">
            <Checkbox id="saved-codes" checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
            <Label htmlFor="saved-codes">I have saved my recovery codes</Label>
          </div>
        </>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          Back
        </Button>
        <Button
          disabled={step === "save" && !saved}
          onClick={() => (index < TWO_FACTOR_STEPS.length - 1 ? setIndex(index + 1) : toast.success("Setup finished"))}
        >
          {step === "save" ? "Done" : "Continue"}
        </Button>
      </div>
    </div>
  );
}

const INITIAL_SESSIONS: SessionInfo[] = [
  { id: "s1", device: "Firefox on macOS", kind: "desktop", ip: "203.0.113.24", lastActive: "Just now", current: true },
  { id: "s2", device: "Safari on iPhone", kind: "mobile", ip: "198.51.100.7", lastActive: "2 hours ago" },
  { id: "s3", device: "Chrome on Windows", kind: "desktop", ip: "192.0.2.118", lastActive: "3 days ago" },
];

function SessionsDemo() {
  const [sessions, setSessions] = React.useState(INITIAL_SESSIONS);
  return (
    <div className="flex flex-col gap-3">
      <SessionsTable sessions={sessions} onRevoke={(id) => setSessions((list) => list.filter((s) => s.id !== id))} />
      <div>
        <Button variant="secondary" size="sm" onClick={() => setSessions(INITIAL_SESSIONS)}>
          Reset demo
        </Button>
      </div>
    </div>
  );
}

function AvatarDemo() {
  const [src, setSrc] = React.useState<string | null>(null);
  const user = { id: "u-ana", name: "Ana Novak" };
  return (
    <AvatarUploader
      user={user}
      src={src}
      onUpload={async (file) => {
        await new Promise((r) => setTimeout(r, 600));
        if (file.name.startsWith("fail")) return { ok: false, message: "The server rejected this image." };
        // Demo preview only: the real page stores the file and passes its URL.
        setSrc((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(file);
        });
      }}
      onRemove={() => setSrc(null)}
    />
  );
}

export function AuthShowcase() {
  return (
    <>
      <Section title="Auth: code page (card, OTP input, resend)">
        <LoginCodeDemo />
      </Section>

      <Section title="OTP input states">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>Default</Label>
            <OtpInput aria-label="Default example" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Filled</Label>
            <OtpInput aria-label="Filled example" defaultValue="482915" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Invalid</Label>
            <OtpInput aria-label="Invalid example" defaultValue="000000" invalid />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Disabled</Label>
            <OtpInput aria-label="Disabled example" defaultValue="123" disabled />
          </div>
        </div>
      </Section>

      <Section title="Auth: sign-in email card">
        <div className="flex justify-center rounded-lg border border-dashed border-border-strong bg-background p-6">
          <AuthCard appName={APP_NAME} title="Sign in" footer="Access is by invitation only">
            <div className="flex flex-col gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="auth-email">Email</Label>
                <Input id="auth-email" type="email" placeholder="you@company.com" autoComplete="email" />
              </div>
              <Button className="w-full">Continue</Button>
            </div>
          </AuthCard>
        </div>
      </Section>

      <Section title="Two-factor wizard (stepper, QR box, recovery codes)">
        <TwoFactorDemo />
      </Section>

      <Section title="Sessions table">
        <SessionsDemo />
      </Section>

      <Section title="Avatar uploader">
        <AvatarDemo />
        <p className="text-xs text-muted-foreground">Demo: pick an image. A file name starting with “fail” shows the server-error state.</p>
      </Section>
    </>
  );
}
