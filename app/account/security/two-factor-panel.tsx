"use client";

import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import * as React from "react";
import { QrCodeBox } from "@/components/auth/qr-code-box";
import { RecoveryCodes } from "@/components/auth/recovery-codes";
import { type TwoFactorStep, TwoFactorStepper } from "@/components/auth/two-factor-stepper";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { OtpInput } from "@/components/ui/otp-input";
import { postJson } from "@/lib/client/api";

type Setup = { secret: string; otpauthUri: string };

/** Visual placeholder; the real secret and otpauth URI come from the server. */
function QrPlaceholder() {
  return (
    <svg viewBox="0 0 10 10" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" className="size-24">
      <path d="M0 0h3v3H0zM7 0h3v3H7zM0 7h3v3H0zM4 1h1v1H4zM5 3h2v1H5zM1 5h2v1H1zM4 5h1v1H4zM6 6h1v1H6zM8 5h1v1H8zM4 8h3v1H4zM8 8h1v1H8z" />
    </svg>
  );
}

function TwoFactorPanel({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = React.useState(initialEnabled);
  const [wizard, setWizard] = React.useState<TwoFactorStep | null>(null);
  const [mode, setMode] = React.useState<"regenerate" | "disable" | null>(null);
  const [setup, setSetup] = React.useState<Setup | null>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [newCodes, setNewCodes] = React.useState<string[] | null>(null);

  const reset = () => {
    setCode("");
    setError(null);
    setSaved(false);
  };

  const startSetup = async () => {
    reset();
    const result = await postJson<Setup>("/api/auth/2fa/setup", {});
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setSetup(result.data);
    setWizard("scan");
  };

  const confirmCode = async (value: string) => {
    reset();
    if (mode === "regenerate") {
      const result = await postJson<{ recoveryCodes: string[] }>("/api/auth/2fa/regenerate", { code: value });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setNewCodes(result.data.recoveryCodes);
      setMode(null);
      return;
    }
    if (mode === "disable") {
      const result = await postJson<{ ok: true }>("/api/auth/2fa/disable", { code: value });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setEnabled(false);
      setMode(null);
      setSetup(null);
      return;
    }
    const result = await postJson<{ recoveryCodes: string[] }>("/api/auth/2fa/confirm", { code: value });
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setNewCodes(result.data.recoveryCodes);
    setWizard("save");
  };

  const advanceWizard = async () => {
    if (wizard === "scan") {
      setWizard("confirm");
    } else if (wizard === "confirm") {
      await confirmCode(code);
    } else if (wizard === "save") {
      setEnabled(true);
      setWizard(null);
      setSetup(null);
      reset();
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
          {wizard === "scan" && setup ? (
            <QrCodeBox secret={setup.secret} alt="Authenticator setup key">
              <QrPlaceholder />
            </QrCodeBox>
          ) : null}
          {wizard === "confirm" ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">Enter the 6-digit code from your app to confirm.</p>
              <OtpInput
                aria-label="Confirmation code"
                aria-describedby="two-factor-setup-error"
                invalid={Boolean(error)}
                value={code}
                onValueChange={(value) => {
                  setCode(value);
                  setError(null);
                }}
                onComplete={confirmCode}
              />
            </div>
          ) : null}
          {wizard === "save" ? (
            <>
              <p className="text-sm">Save your recovery codes now. They are shown only once.</p>
              <RecoveryCodes codes={newCodes ?? []} appName="Workspace" />
              <div className="flex items-center gap-2">
                <Checkbox id="saved-codes" checked={saved} onCheckedChange={(value) => setSaved(value === true)} />
                <Label htmlFor="saved-codes">I have saved my recovery codes</Label>
              </div>
            </>
          ) : null}
          {error ? (
            <p id="two-factor-setup-error" role="alert" className="text-xs text-destructive">
              {error}
            </p>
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
            <Button type="button" onClick={startSetup}>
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
            invalid={Boolean(error)}
            value={code}
            onValueChange={(value) => {
              setCode(value);
              setError(null);
            }}
            onComplete={confirmCode}
          />
          {error ? (
            <p id="security-code-error" role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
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

      {newCodes && !wizard ? (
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
