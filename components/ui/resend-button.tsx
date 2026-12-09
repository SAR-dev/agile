"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ResendButtonProps = {
  /** Sends the code again. Return `false` (or throw) to skip the cooldown, e.g. when the request failed. */
  onResend: () => unknown;
  /** Seconds to wait between sends. Default 60 (matches the server cooldown). */
  cooldownSeconds?: number;
  /** Start in cooldown, because a code was just sent. Default true. */
  startCoolingDown?: boolean;
  label?: string;
  className?: string;
};

/** "Resend code" that stays disabled for 60 seconds and shows the countdown. The server enforces the cooldown too. */
function ResendButton({ onResend, cooldownSeconds = 60, startCoolingDown = true, label, className }: ResendButtonProps) {
  const t = useTranslations("auth");
  const text = label ?? t("resendCode");
  const [deadline, setDeadline] = React.useState<number | null>(null);
  // Start from the full count so server and client render the same text.
  const [remaining, setRemaining] = React.useState(startCoolingDown ? cooldownSeconds : 0);
  const [pending, setPending] = React.useState(false);

  const start = React.useCallback(() => {
    setDeadline(Date.now() + cooldownSeconds * 1000);
    setRemaining(cooldownSeconds);
  }, [cooldownSeconds]);

  React.useEffect(() => {
    if (startCoolingDown) start();
  }, [startCoolingDown, start]);

  React.useEffect(() => {
    if (deadline === null) return;
    // Derive from the clock (not a decrementing counter) so background tabs do not drift.
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) setDeadline(null);
    };
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deadline]);

  const handleClick = async () => {
    if (remaining > 0 || pending) return;
    setPending(true);
    try {
      const result = await onResend();
      if (result !== false) start();
    } catch {
      // The caller reports the error (toast / inline text). No cooldown when nothing was sent.
    } finally {
      setPending(false);
    }
  };

  const cooling = remaining > 0;
  return (
    <Button
      type="button"
      variant="link"
      data-slot="resend-button"
      disabled={cooling || pending}
      onClick={handleClick}
      className={cn("tabular-nums", className)}
    >
      {cooling ? t("resendIn", { label: text, seconds: remaining }) : pending ? t("sending") : text}
    </Button>
  );
}

export type { ResendButtonProps };
export { ResendButton };
