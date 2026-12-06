"use client";

import * as React from "react";
import { toast } from "sonner";
import { updateDigestAction, updateNotificationPreferenceAction } from "@/app/actions/preferences";
import { type NotificationSettingRow, NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Channel = "inApp" | "email";
type Digest = "off" | "daily";

export function NotificationSettingsClient({
  rows: initialRows,
  digest: initialDigest,
  timezone,
}: {
  rows: NotificationSettingRow[];
  digest: Digest;
  timezone: string;
}) {
  const [rows, setRows] = React.useState(initialRows);
  const [digest, setDigest] = React.useState<Digest>(initialDigest);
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

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">Delivery preferences</h2>
          {saved ? (
            <span role="status" className="text-xs text-muted-foreground">
              Saved
            </span>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">Changes save automatically.</p>
        <NotificationSettingsMatrix rows={rows} onChange={(type, channel, enabled) => void changePreference(type, channel, enabled)} />
      </section>

      <section className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="email-digest">Email digest</Label>
        <Select value={digest} onValueChange={(value) => void changeDigest(value)}>
          <SelectTrigger id="email-digest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="off">Off</SelectItem>
            <SelectItem value="daily">Daily</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">The daily digest is sent at 08:00 in your account timezone ({timezone}).</p>
      </section>
    </div>
  );
}
