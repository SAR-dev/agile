"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateTimezoneAction } from "@/app/actions/preferences";
import { Button } from "@/components/ui/button";
import { isTimeZone, sameClock } from "@/lib/timezone";

const KEY = "timezone-alert.dismissed";

/**
 * Says so when the computer's clock differs from the timezone in settings.
 * Checked after mount: the server cannot know the computer's zone.
 */
export function TimezoneAlert({ timeZone }: { timeZone: string }) {
  const t = useTranslations("timezoneAlert");
  const terr = useTranslations("errors");
  const router = useRouter();
  const [computer, setComputer] = React.useState<string | null>(null);
  const [dismissed, setDismissed] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(KEY));
    } catch {
      // Storage can be blocked: the alert shows until the zones match.
    }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Some browsers report a placeholder such as "Etc/Unknown": nothing to compare then.
    if (zone && isTimeZone(zone)) setComputer(zone);
  }, []);

  const pair = `${timeZone}|${computer}`;
  if (!computer || dismissed === pair || sameClock(timeZone, computer)) return null;

  const dismiss = () => {
    setDismissed(pair);
    try {
      window.localStorage.setItem(KEY, pair);
    } catch {
      // Dismissed for this visit only.
    }
  };

  const saveComputerZone = async () => {
    setPending(true);
    try {
      const result = await updateTimezoneAction({ timezone: computer });
      if (result.ok) router.refresh();
      else toast.error(result.error.message);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setPending(false);
    }
  };

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-primary-subtle px-5 py-2 text-sm">
      <p className="min-w-60 flex-1">
        {t.rich("body", { computer, settings: timeZone, strong: (chunks: React.ReactNode) => <strong>{chunks}</strong> })}
      </p>
      <Button type="button" size="sm" disabled={pending} onClick={() => void saveComputerZone()}>
        {t("use", { zone: computer })}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
        {t("dismiss")}
      </Button>
    </div>
  );
}
