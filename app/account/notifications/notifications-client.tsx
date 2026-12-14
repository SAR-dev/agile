"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { rotateFeedTokenAction, updateDigestAction, updateNotificationPreferenceAction } from "@/app/actions/preferences";
import { type NotificationSettingRow, NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
  const terr = useTranslations("errors");
  const [rows, setRows] = React.useState(initialRows);
  const [digest, setDigest] = React.useState<Digest>(initialDigest);
  const [hasFeedToken, setHasFeedToken] = React.useState(initialHasFeedToken);
  const [feedUrl, setFeedUrl] = React.useState<string | null>(null);
  const [rotatingFeed, setRotatingFeed] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [pendingCells, setPendingCells] = React.useState<ReadonlySet<string>>(new Set());
  const [digestPending, setDigestPending] = React.useState(false);

  React.useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(timer);
  }, [saved]);

  async function changePreference(type: string, channel: Channel, enabled: boolean) {
    const key = `${type}:${channel}`;
    if (pendingCells.has(key)) return;
    const previous = rows.find((row) => row.type === type)?.[channel] ?? false;
    setPendingCells((current) => new Set(current).add(key));
    setRows((current) => current.map((row) => (row.type === type ? { ...row, [channel]: enabled } : row)));
    try {
      const result = await updateNotificationPreferenceAction({ type, channel, enabled });
      if (!result.ok) {
        setRows((current) => current.map((row) => (row.type === type ? { ...row, [channel]: previous } : row)));
        toast.error(result.error.message);
        return;
      }
      setSaved(true);
    } catch {
      setRows((current) => current.map((row) => (row.type === type ? { ...row, [channel]: previous } : row)));
      toast.error(terr("unexpected"));
    } finally {
      setPendingCells((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  async function changeDigest(value: string) {
    if (digestPending) return;
    const next: Digest = value === "daily" ? "daily" : "off";
    const previous = digest;
    setDigest(next);
    setDigestPending(true);
    try {
      const result = await updateDigestAction({ digest: next });
      if (!result.ok) {
        setDigest(previous);
        toast.error(result.error.message);
        return;
      }
      setSaved(true);
    } catch {
      setDigest(previous);
      toast.error(terr("unexpected"));
    } finally {
      setDigestPending(false);
    }
  }

  async function rotateFeed() {
    if (rotatingFeed) return;
    setRotatingFeed(true);
    try {
      const result = await rotateFeedTokenAction();
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setHasFeedToken(true);
      setFeedUrl(`${window.location.origin}/api/feed/${result.data.token}.ics`);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setRotatingFeed(false);
    }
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
        <NotificationSettingsMatrix
          rows={rows}
          pendingKeys={pendingCells}
          onChange={(type, channel, enabled) => void changePreference(type, channel, enabled)}
        />
      </section>

      <section className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="email-digest">{t("emailDigest")}</Label>
        <Select value={digest} disabled={digestPending} onValueChange={(value) => void changeDigest(value)}>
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
          <SecretReveal
            value={feedUrl}
            title={t("calendarFeed")}
            onRotate={() => void rotateFeed()}
            rotateDisabled={rotatingFeed}
            rotateConfirmTitle={t("rotateFeedTitle")}
            rotateConfirmBody={t("rotateFeedBody")}
          />
        ) : hasFeedToken ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{t("feedTokenActive")}</p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="secondary" size="sm" disabled={rotatingFeed} aria-busy={rotatingFeed || undefined}>
                  {t("rotateFeedToken")}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("rotateFeedTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("rotateFeedBody")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction disabled={rotatingFeed} onClick={() => void rotateFeed()}>
                    {t("rotateFeedToken")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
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
