"use client";

import * as React from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Channel = "inApp" | "email";

/** Serializable row supplied by the server; `type` is the notification preference key. */
export type NotificationSettingRow = {
  type: string;
  label: string;
  description?: string;
  inApp: boolean;
  email: boolean;
};

export type NotificationSettingsMatrixProps = {
  rows?: readonly NotificationSettingRow[];
  onChange?: (type: string, channel: Channel, enabled: boolean) => void;
  className?: string;
};

const CHANNELS: { key: Channel; label: string }[] = [
  { key: "inApp", label: "in app" },
  { key: "email", label: "email" },
];

/** Controlled notification types × delivery channels table; the page owns the state. */
function NotificationSettingsMatrix({ rows = [], onChange, className }: NotificationSettingsMatrixProps) {
  const uid = React.useId();

  return (
    <Table data-slot="notification-settings-matrix" className={cn("max-w-lg", className)}>
      <caption className="sr-only">Notification delivery preferences</caption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Notification</TableHead>
          <TableHead className="w-20 text-center">In app</TableHead>
          <TableHead className="w-20 text-center">Email</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.type} className="hover:bg-transparent">
            <TableCell className="pl-0">
              <span className="block font-medium">{row.label}</span>
              {row.description ? <span className="block text-xs text-muted-foreground">{row.description}</span> : null}
            </TableCell>
            {CHANNELS.map((channel) => {
              const checkboxId = `${uid}-${row.type}-${channel.key}`;
              return (
                <TableCell key={channel.key} className="text-center">
                  <label htmlFor={checkboxId} className="sr-only">
                    {row.label} {channel.label}
                  </label>
                  <Checkbox
                    id={checkboxId}
                    checked={row[channel.key]}
                    onCheckedChange={(value) => onChange?.(row.type, channel.key, value === true)}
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
