"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { DemoBadge } from "@/components/auth/demo-badge";
import { type DemoRoleOption, DemoRoles } from "@/components/auth/demo-roles";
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
import { SEED_EMAILS } from "@/db/seed-ids";
import { Section } from "./section";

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
  const t = useTranslations("showcase.auth");
  const ta = useTranslations("auth");
  const [invalid, setInvalid] = React.useState(false);
  const [code, setCode] = React.useState("");

  const verify = (value: string) => {
    // Demo only. The real check happens on the server and the message stays generic.
    if (value === "123456") {
      toast.success(t("codeAccepted"));
      setInvalid(false);
    } else {
      setInvalid(true);
    }
  };

  return (
    <div className="flex justify-center rounded-lg border border-dashed border-border-strong bg-background p-6">
      <AuthCard
        appName={ta("appName")}
        title={ta("checkEmail")}
        description={ta.rich("codeSentTo", {
          email: "ana@example.com",
          strong: (chunks: React.ReactNode) => <span className="font-medium text-foreground">{chunks}</span>,
        })}
        footer={ta("inviteOnly")}
      >
        <div className="flex flex-col gap-2">
          <OtpInput
            autoFocus={false}
            aria-label={t("signInCode")}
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
            {invalid ? ta("codeInvalid") : ""}
          </p>
          <p className="text-xs text-muted-foreground">{t("demoCodeHint")}</p>
        </div>
        <div className="flex items-center justify-between">
          <ResendButton onResend={() => toast.success(t("newCodeSent"))} cooldownSeconds={10} />
          <Button variant="link" type="button">
            {ta("differentEmail")}
          </Button>
        </div>
      </AuthCard>
    </div>
  );
}

/** The same three accounts as lib/auth/demo.ts, built from the pure seed module because that one reads env. */
const DEMO_ROLE_OPTIONS: readonly DemoRoleOption[] = [
  { role: "system-admin", email: SEED_EMAILS.admin },
  { role: "project-admin", email: SEED_EMAILS.owner },
  { role: "project-member", email: SEED_EMAILS.member },
];

function DemoModeDemo() {
  const ta = useTranslations("auth");
  const [email, setEmail] = React.useState("");
  return (
    <div className="flex justify-center rounded-lg border border-dashed border-border-strong bg-background p-6">
      <div className="flex w-full max-w-[380px] flex-col gap-4">
        <DemoBadge className="self-center" />
        <AuthCard appName={ta("appName")} title={ta("signIn")} footer={ta("inviteOnly")}>
          <div className="flex flex-col gap-5">
            <DemoRoles roles={DEMO_ROLE_OPTIONS} selectedEmail={email} onSelect={setEmail} />
            <div className="flex flex-col gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="demo-auth-email">{ta("email")}</Label>
                <Input
                  id="demo-auth-email"
                  type="email"
                  placeholder={ta("emailPlaceholder")}
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <Button className="w-full">{ta("continue")}</Button>
            </div>
          </div>
        </AuthCard>
      </div>
    </div>
  );
}

function TwoFactorDemo() {
  const t = useTranslations("showcase.auth");
  const ta = useTranslations("auth");
  const tc = useTranslations("account");
  const [index, setIndex] = React.useState(0);
  const [saved, setSaved] = React.useState(false);
  const step = TWO_FACTOR_STEPS[index].id;

  return (
    <div className="flex max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <TwoFactorStepper step={step} />
      {step === "scan" ? (
        <>
          <p className="text-sm text-muted-foreground">{t("scanQr")}</p>
          <QrCodeBox secret="JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP" alt={t("qrAlt")}>
            <FakeQr />
          </QrCodeBox>
        </>
      ) : null}
      {step === "confirm" ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{tc("confirmHint")}</p>
          <OtpInput aria-label={ta("authenticatorCode")} />
        </div>
      ) : null}
      {step === "save" ? (
        <>
          <p className="text-sm text-muted-foreground">{t("twoFactorOn")}</p>
          <RecoveryCodes
            appName={ta("appName")}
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
            <Label htmlFor="saved-codes">{tc("savedCodesCheckbox")}</Label>
          </div>
        </>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          {tc("back")}
        </Button>
        <Button
          disabled={step === "save" && !saved}
          onClick={() => (index < TWO_FACTOR_STEPS.length - 1 ? setIndex(index + 1) : toast.success(t("setupFinished")))}
        >
          {step === "save" ? tc("done") : ta("continue")}
        </Button>
      </div>
    </div>
  );
}

function SessionsDemo() {
  const t = useTranslations("showcase.auth");
  const initialSessions: SessionInfo[] = [
    { id: "s1", device: "Firefox on macOS", kind: "desktop", ip: "203.0.113.24", lastActive: t("justNow"), current: true },
    { id: "s2", device: "Safari on iPhone", kind: "mobile", ip: "198.51.100.7", lastActive: t("hoursAgo", { count: 2 }) },
    { id: "s3", device: "Chrome on Windows", kind: "desktop", ip: "192.0.2.118", lastActive: t("daysAgo", { count: 3 }) },
  ];
  const [sessions, setSessions] = React.useState(initialSessions);
  return (
    <div className="flex flex-col gap-3">
      <SessionsTable sessions={sessions} onRevoke={(id) => setSessions((list) => list.filter((s) => s.id !== id))} />
      <div>
        <Button variant="secondary" size="sm" onClick={() => setSessions(initialSessions)}>
          {t("resetDemo")}
        </Button>
      </div>
    </div>
  );
}

export function AuthShowcase() {
  const t = useTranslations("showcase.auth");
  const ta = useTranslations("auth");
  return (
    <>
      <Section title={t("sectionCode")} nav={t("sectionCodeNav")} group="auth">
        <LoginCodeDemo />
      </Section>

      <Section title={t("sectionOtp")} group="auth">
        <div className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>{t("default")}</Label>
            <OtpInput aria-label={t("defaultExample")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("filled")}</Label>
            <OtpInput aria-label={t("filledExample")} defaultValue="482915" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("invalid")}</Label>
            <OtpInput aria-label={t("invalidExample")} defaultValue="000000" invalid />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("disabled")}</Label>
            <OtpInput aria-label={t("disabledExample")} defaultValue="123" disabled />
          </div>
        </div>
      </Section>

      <Section title={t("sectionSignIn")} group="auth">
        <div className="flex justify-center rounded-lg border border-dashed border-border-strong bg-background p-6">
          <AuthCard appName={ta("appName")} title={ta("signIn")} footer={ta("inviteOnly")}>
            <div className="flex flex-col gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="auth-email">{ta("email")}</Label>
                <Input id="auth-email" type="email" placeholder={ta("emailPlaceholder")} autoComplete="email" />
              </div>
              <Button className="w-full">{ta("continue")}</Button>
            </div>
          </AuthCard>
        </div>
      </Section>

      <Section title={t("sectionDemo")} nav={t("sectionDemoNav")} group="auth">
        <DemoModeDemo />
      </Section>

      <Section title={t("sectionTwoFactor")} nav={t("sectionTwoFactorNav")} group="auth">
        <TwoFactorDemo />
      </Section>

      <Section title={t("sectionSessions")} group="auth">
        <SessionsDemo />
      </Section>
    </>
  );
}
