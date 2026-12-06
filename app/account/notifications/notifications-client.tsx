"use client";

import * as React from "react";
import { toast } from "sonner";
import { type NotificationSettingRow, NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ROWS: NotificationSettingRow[] = [
  { id: "mentions", label: "Mentions", description: "Someone @mentions you", inApp: true, email: true },
  { id: "assigned", label: "Assigned to me", description: "An issue is assigned to you", inApp: true, email: false },
  { id: "replies", label: "Replies", description: "Someone replies to your comment", inApp: true, email: false },
  { id: "watched", label: "Watched issues", description: "A new comment on an issue you watch", inApp: true, email: false },
  { id: "status", label: "Status changes", description: "The status of an issue you follow changes", inApp: false, email: false },
  { id: "page-comments", label: "Page comments", description: "A comment on a wiki page you follow", inApp: true, email: true },
];

function NotificationSettingsClient() {
  const [digest, setDigest] = React.useState("off");

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Delivery preferences</h2>
        <p className="text-sm text-muted-foreground">Changes save automatically.</p>
        <NotificationSettingsMatrix rows={ROWS} onChange={() => toast.success("Saved")} />
      </section>

      <section className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="email-digest">Email digest</Label>
        <Select
          value={digest}
          onValueChange={(value) => {
            setDigest(value);
            toast.success("Saved");
          }}
        >
          <SelectTrigger id="email-digest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="off">Off</SelectItem>
            <SelectItem value="daily">Daily</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">The daily digest is sent at 08:00 in your account timezone (UTC).</p>
      </section>
    </div>
  );
}

export { NotificationSettingsClient };
