"use client";

import * as React from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Channel = "inApp" | "email";

export type NotificationSettingRow = {
  id: string;
  label: string;
  /** Explains the event; shown as a native tooltip on the row label. */
  description?: string;
  inApp: boolean;
  email: boolean;
};

export type NotificationSettingsMatrixProps = {
  rows?: readonly NotificationSettingRow[];
  onChange?: (rowId: string, channel: Channel, enabled: boolean) => void;
  className?: string;
};

const DEFAULT_ROWS: NotificationSettingRow[] = [
  { id: "mentions", label: "Mentions", description: "Someone @mentions you", inApp: true, email: true },
  { id: "assigned", label: "Issues assigned to me", inApp: true, email: false },
  { id: "comments", label: "Comments on issues I follow", inApp: true, email: false },
  { id: "sprints", label: "Sprint started or completed", inApp: false, email: false },
  { id: "wiki", label: "Wiki page updates", inApp: true, email: true },
];

const CHANNELS: { key: Channel; label: string }[] = [
  { key: "inApp", label: "in app" },
  { key: "email", label: "email" },
];

/** Notification types by delivery channel. State is local demo state; the page supplies real values. */
function NotificationSettingsMatrix({ rows = DEFAULT_ROWS, onChange, className }: NotificationSettingsMatrixProps) {
  const uid = React.useId();
  const [prefs, setPrefs] = React.useState<Record<string, Record<Channel, boolean>>>(() => {
    const initial: Record<string, Record<Channel, boolean>> = {};
    for (const row of rows) initial[row.id] = { inApp: row.inApp, email: row.email };
    return initial;
  });

  function setChannel(rowId: string, channel: Channel, enabled: boolean) {
    setPrefs((current) => ({
      ...current,
      [rowId]: { ...(current[rowId] ?? { inApp: false, email: false }), [channel]: enabled },
    }));
    onChange?.(rowId, channel, enabled);
  }

  return (
    <Table data-slot="notification-settings-matrix" className={cn("max-w-lg", className)}>
      <caption className="sr-only">Notification delivery preferences</caption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>NOTIFICATION</TableHead>
          <TableHead className="w-20 text-center">IN APP</TableHead>
          <TableHead className="w-20 text-center">EMAIL</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id} className="hover:bg-transparent">
            <TableCell className="pl-0">
              <span className="font-medium" title={row.description}>
                {row.label}
              </span>
            </TableCell>
            {CHANNELS.map((channel) => {
              const checkboxId = `${uid}-${row.id}-${channel.key}`;
              return (
                <TableCell key={channel.key} className="text-center">
                  <label htmlFor={checkboxId} className="sr-only">
                    {row.label} {channel.label}
                  </label>
                  <Checkbox
                    id={checkboxId}
                    checked={prefs[row.id]?.[channel.key] ?? false}
                    onCheckedChange={(value) => setChannel(row.id, channel.key, value === true)}
                  />
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export { NotificationSettingsMatrix };
