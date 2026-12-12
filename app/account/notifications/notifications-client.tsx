"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { rotateFeedTokenAction, updateDigestAction, updateNotificationPreferenceAction } from "@/app/actions/preferences";
import { type NotificationSettingRow, NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SecretReveal } from "@/components/ui/secret-reveal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Channel = "inApp" | "email";
type Digest = "off" | "daily";

export function NotificationSettingsClient({
  rows: initialRows,
  digest: initialDigest,
  hasFeedToken: initialHasFeedToken,
}: {
  rows: NotificationSettingRow[];
  digest: Digest;
  hasFeedToken: boolean;
}) {
  const t = useTranslations("account");
  const [rows, setRows] = React.useState(initialRows);
  const [digest, setDigest] = React.useState<Digest>(initialDigest);
  const [hasFeedToken, setHasFeedToken] = React.useState(initialHasFeedToken);
  const [feedUrl, setFeedUrl] = React.useState<string | null>(null);
  const [rotatingFeed, setRotatingFeed] = React.useState(false);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(timer);
  }, [saved]);

  async function changePreference(type: string, channel: Channel, enabled: boolean) {
    const previous = rows.find((row) => row.type === type)?.[channel] ?? false;
    setRows((current) => current.map((row) => (row.type === type ? { ...row, [channel]: enabled } : row)));

    const result = await updateNotificationPreferenceAction({ type, channel, enabled });
    if (!result.ok) {
      setRows((current) => current.map((row) => (row.type === type ? { ...row, [channel]: previous } : row)));
      toast.error(result.error.message);
      return;
    }
    setSaved(true);
  }

  async function changeDigest(value: string) {
    const next: Digest = value === "daily" ? "daily" : "off";
    const previous = digest;
    setDigest(next);

    const result = await updateDigestAction({ digest: next });
    if (!result.ok) {
      setDigest(previous);
      toast.error(result.error.message);
      return;
    }
    setSaved(true);
  }

  async function rotateFeed() {
    setRotatingFeed(true);
    const result = await rotateFeedTokenAction();
    setRotatingFeed(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setHasFeedToken(true);
    setFeedUrl(`${window.location.origin}/api/feed/${result.data.token}.ics`);
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">{t("deliveryPreferences")}</h2>
          <span role="status" aria-live="polite" className="text-xs text-muted-foreground">
            {saved ? t("saved") : ""}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{t("autoSave")}</p>
        <NotificationSettingsMatrix rows={rows} onChange={(type, channel, enabled) => void changePreference(type, channel, enabled)} />
      </section>

      <section className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="email-digest">{t("emailDigest")}</Label>
        <Select value={digest} onValueChange={(value) => void changeDigest(value)}>
          <SelectTrigger id="email-digest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="off">{t("digestOff")}</SelectItem>
            <SelectItem value="daily">{t("digestDaily")}</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{t("digestNote")}</p>
      </section>

      <section className="flex max-w-xl flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("calendarFeed")}</h2>
        <p className="text-sm text-muted-foreground">{t("calendarFeedDesc")}</p>
        {feedUrl ? (
          <SecretReveal value={feedUrl} title={t("calendarFeed")} onRotate={() => void rotateFeed()} rotateDisabled={rotatingFeed} />
        ) : hasFeedToken ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{t("feedTokenActive")}</p>
            <Button type="button" variant="secondary" size="sm" disabled={rotatingFeed} onClick={() => void rotateFeed()}>
              {t("rotateFeedToken")}
            </Button>
          </div>
        ) : (
          <div>
            <Button type="button" variant="secondary" size="sm" disabled={rotatingFeed} onClick={() => void rotateFeed()}>
              {t("createFeedToken")}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
