"use client";

import { useTranslations } from "next-intl";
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
  /** No email exists for this type, so its email cell has no checkbox. */
  inAppOnly?: boolean;
};

export type NotificationSettingsMatrixProps = {
  rows?: readonly NotificationSettingRow[];
  onChange?: (type: string, channel: Channel, enabled: boolean) => void;
  /** Cell keys (`type:channel`) whose save is in flight; those checkboxes are disabled. */
  pendingKeys?: ReadonlySet<string>;
  className?: string;
};

/** Controlled notification types × delivery channels table; the page owns the state. */
function NotificationSettingsMatrix({ rows = [], onChange, pendingKeys, className }: NotificationSettingsMatrixProps) {
  const uid = React.useId();
  const t = useTranslations("account");
  const channels: { key: Channel; label: string }[] = [
    { key: "inApp", label: t("channelInApp") },
    { key: "email", label: t("channelEmail") },
  ];

  return (
    <Table data-slot="notification-settings-matrix" className={cn("max-w-lg", className)}>
      <caption className="sr-only">{t("matrixCaption")}</caption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-0">{t("matrixNotification")}</TableHead>
          <TableHead className="w-14 text-center sm:w-20">{t("matrixInApp")}</TableHead>
          <TableHead className="w-14 text-center sm:w-20">{t("matrixEmail")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.type} className="hover:bg-transparent">
            <TableCell className="py-1.5 pl-0 whitespace-normal">
              <span className="block font-medium">{row.label}</span>
              {row.description ? <span className="block text-xs text-muted-foreground">{row.description}</span> : null}
            </TableCell>
            {channels.map((channel) => {
              const checkboxId = `${uid}-${row.type}-${channel.key}`;
              if (channel.key === "email" && row.inAppOnly) {
                return (
                  <TableCell key={channel.key} className="text-center text-muted-foreground">
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t("matrixNoEmail")}</span>
                  </TableCell>
                );
              }
              return (
                <TableCell key={channel.key} className="text-center">
                  <label id={`${checkboxId}-label`} htmlFor={checkboxId} className="sr-only">
                    {row.label} {channel.label}
                  </label>
                  <Checkbox
                    id={checkboxId}
                    aria-labelledby={`${checkboxId}-label`}
                    disabled={pendingKeys?.has(`${row.type}:${channel.key}`)}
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
