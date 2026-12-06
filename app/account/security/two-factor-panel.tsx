"use client";

import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { QrCodeBox } from "@/components/auth/qr-code-box";
import { RecoveryCodes } from "@/components/auth/recovery-codes";
import { type TwoFactorStep, TwoFactorStepper } from "@/components/auth/two-factor-stepper";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { OtpInput } from "@/components/ui/otp-input";

/** Prototype only: a real setup key and codes come from the server and are never reused. */
const SETUP_KEY = "JBSWY3DPEHPK3PXP";
const DEMO_CODE = "123456";
const FIRST_CODES = "K7M2X9QWPA R4TH8ZLNVC B3YD6FGJ2E M9XQ5WKA7S P2LC8VNH4D T6JR3ZBY9F W5GN7QXE2K H8DA4MCU6V Z3FK9PLS5R C7VB2YTJ8N".split(
  " ",
);
const NEW_CODES = "A2B3C4D5E6 F7G8H9J2K3 L4M5N6P7Q8 R9S2T3U4V5 W6X7Y8Z2A3 B4C5D6E7F8 G9H2J3K4L5 M6N7P8Q9R2 S3T4U5V6W7 X8Y9Z2A3B4".split(
  " ",
);

/** Static placeholder for the prototype; a real QR code is generated from the setup key on the server. */
function DemoQr() {
  return (
    <svg viewBox="0 0 10 10" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M0 0h3v3H0zM7 0h3v3H7zM0 7h3v3H0zM4 1h1v1H4zM5 3h2v1H5zM1 5h2v1H1zM4 5h1v1H4zM6 6h1v1H6zM8 5h1v1H8zM4 8h3v1H4zM8 8h1v1H8z" />
    </svg>
  );
}

function TwoFactorPanel() {
  const [enabled, setEnabled] = React.useState(false);
  const [wizard, setWizard] = React.useState<TwoFactorStep | null>(null);
  const [mode, setMode] = React.useState<"regenerate" | "disable" | null>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [newCodes, setNewCodes] = React.useState<string[] | null>(null);

  const reset = () => {
    setCode("");
    setError(false);
    setSaved(false);
  };

  const confirmCode = (value: string) => {
    if (value !== DEMO_CODE) {
      setError(true);
      return;
    }
    reset();
    if (mode === "regenerate") {
      setNewCodes(NEW_CODES);
      toast.success("Recovery codes regenerated");
    } else if (mode === "disable") {
      setEnabled(false);
      toast.success("Two-factor authentication disabled");
    } else {
      setWizard("save");
      return;
    }
    setMode(null);
  };

  const advanceWizard = () => {
    if (wizard === "scan") {
      setWizard("confirm");
    } else if (wizard === "confirm") {
      confirmCode(code);
    } else if (wizard === "save") {
      setEnabled(true);
      setWizard(null);
      reset();
      toast.success("Two-factor authentication enabled");
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Two-factor authentication</h2>
        <Lozenge tone={enabled ? "done" : "neutral"}>{enabled ? "Enabled" : "Off"}</Lozenge>
      </div>
      <p className="text-sm text-muted-foreground">Add a code from your authenticator app after your email code.</p>

      {wizard ? (
        <div className="flex max-w-lg flex-col gap-4 rounded-lg border border-border bg-muted p-4">
          <TwoFactorStepper step={wizard} />
          {wizard === "scan" ? (
            <QrCodeBox secret={SETUP_KEY} alt="Prototype QR code for your authenticator app">
              <DemoQr />
            </QrCodeBox>
          ) : null}
          {wizard === "confirm" ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">Enter the 6-digit code from your app to confirm.</p>
              <OtpInput
                aria-label="Confirmation code"
                aria-describedby="two-factor-setup-error"
                invalid={error}
                value={code}
                onValueChange={(value) => {
                  setCode(value);
                  setError(false);
                }}
                onComplete={confirmCode}
              />
              <p id="two-factor-setup-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                {error ? "That code wasn't valid. Try again." : ""}
              </p>
            </div>
          ) : null}
          {wizard === "save" ? (
            <>
              <p className="text-sm">Save your recovery codes now. They are shown only once.</p>
              <RecoveryCodes codes={FIRST_CODES} appName="Workspace" />
              <div className="flex items-center gap-2">
                <Checkbox id="saved-codes" checked={saved} onCheckedChange={(value) => setSaved(value === true)} />
                <Label htmlFor="saved-codes">I have saved my recovery codes</Label>
              </div>
            </>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={wizard === "scan"}
              onClick={() => setWizard(wizard === "save" ? "confirm" : "scan")}
            >
              Back
            </Button>
            <Button type="button" disabled={wizard === "save" && !saved} onClick={advanceWizard}>
              {wizard === "save" ? "Done" : "Continue"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {enabled ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  reset();
                  setMode("regenerate");
                }}
              >
                <KeyRound className="size-4" aria-hidden="true" />
                Regenerate recovery codes
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  reset();
                  setMode("disable");
                }}
              >
                <ShieldOff className="size-4" aria-hidden="true" />
                Disable
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={() => {
                reset();
                setWizard("scan");
              }}
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              Enable two-factor
            </Button>
          )}
        </div>
      )}

      {mode ? (
        <div className="flex max-w-lg flex-col gap-2 rounded-lg border border-border bg-muted p-4">
          <p className="text-sm font-medium">
            {mode === "disable" ? "Enter a fresh code to disable" : "Enter a fresh code to regenerate codes"}
          </p>
          <OtpInput
            aria-label="Current authenticator code"
            aria-describedby="security-code-error"
            invalid={error}
            value={code}
            onValueChange={(value) => {
              setCode(value);
              setError(false);
            }}
            onComplete={(value) => confirmCode(value)}
          />
          <p id="security-code-error" role={error ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
            {error ? "That code wasn't valid. Try again." : ""}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setMode(null);
                reset();
              }}
            >
              Cancel
            </Button>
            <Button type="button" variant={mode === "disable" ? "destructive" : "default"} onClick={() => confirmCode(code)}>
              Confirm
            </Button>
          </div>
        </div>
      ) : null}

      {newCodes ? (
        <div className="flex max-w-lg flex-col gap-3 rounded-lg border border-border bg-muted p-4">
          <p className="text-sm font-medium">Your new recovery codes</p>
          <p className="text-xs text-muted-foreground">These replace the previous set and are shown only now.</p>
          <RecoveryCodes codes={newCodes} appName="Workspace" />
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={() => setNewCodes(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export { TwoFactorPanel };
