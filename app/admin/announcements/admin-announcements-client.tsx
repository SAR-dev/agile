"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { adminCreateAnnouncementAction, adminSetAnnouncementActiveAction } from "@/app/actions/admin";
import { ANNOUNCEMENT_KIND_LABEL, type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useAdminAction } from "../use-admin-action";

type Row = { id: string; message: string; kind: AnnouncementKind; active: boolean; endsAt: string | null };

const MAX_LENGTH = 500;
const KIND_TONE: Record<AnnouncementKind, "progress" | "danger" | "neutral"> = {
  info: "progress",
  warning: "danger",
  maintenance: "neutral",
};

export function AdminAnnouncementsClient({ announcements }: { announcements: Row[] }) {
  const t = useTranslations("admin");
  const te = useTranslations("enums");
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<AnnouncementKind>("info");
  const { run, pending } = useAdminAction();
  const trimmed = message.trim();

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          run(
            () => adminCreateAnnouncementAction({ message: trimmed, kind, endsAt: null }),
            t("announcementPublished"),
            () => setMessage(""),
          );
        }}
      >
        <div className="grid items-start gap-3 sm:grid-cols-[1fr_180px]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-message" className="text-xs font-medium">
              {t("announcementMessage")}
            </Label>
            <Textarea
              id="announcement-message"
              rows={3}
              aria-describedby="announcement-count"
              value={message}
              disabled={pending}
              maxLength={MAX_LENGTH}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={t("announcementPlaceholder")}
            />
            <p id="announcement-count" className="text-right text-xs text-muted-foreground tabular-nums">
              {message.length}/{MAX_LENGTH}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-kind" className="text-xs font-medium">
              {t("style")}
            </Label>
            <Select value={kind} disabled={pending} onValueChange={(value) => setKind(value as AnnouncementKind)}>
              <SelectTrigger id="announcement-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(ANNOUNCEMENT_KIND_LABEL) as AnnouncementKind[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {value === "info"
                      ? te("announcementKind.info")
                      : value === "warning"
                        ? te("announcementKind.warning")
                        : te("announcementKind.maintenance")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {trimmed ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">{t("preview")}</span>
            <div aria-hidden="true" className={cn("rounded-lg px-4 py-2 text-center text-sm", announcementToneClass(kind))}>
              {trimmed}
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{t("announcementNote")}</p>
          <Button type="submit" disabled={pending || !trimmed}>
            {t("publish")}
          </Button>
        </div>
      </form>

      <section aria-labelledby="history-heading" className="flex flex-col gap-2">
        <h2 id="history-heading" className="text-lg font-semibold">
          {t("history")}
        </h2>
        {announcements.length === 0 ? (
          <EmptyState title={t("noAnnouncements")} />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-3">{t("message")}</TableHead>
                  <TableHead>{t("style")}</TableHead>
                  <TableHead>{t("announcementStatus")}</TableHead>
                  <TableHead className="pr-3 text-right">
                    <span className="sr-only">{t("actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {announcements.map((row) => (
                  <TableRow key={row.id} className="h-12">
                    <TableCell className="max-w-0 min-w-52 pl-3 whitespace-normal">
                      <p className="line-clamp-2 text-sm">{row.message}</p>
                      {row.endsAt ? <p className="text-xs text-muted-foreground">{t("until", { date: row.endsAt })}</p> : null}
                    </TableCell>
                    <TableCell>
                      <Lozenge tone={KIND_TONE[row.kind]}>
                        {row.kind === "info"
                          ? te("announcementKind.info")
                          : row.kind === "warning"
                            ? te("announcementKind.warning")
                            : te("announcementKind.maintenance")}
                      </Lozenge>
                    </TableCell>
                    <TableCell>{row.active ? <Lozenge tone="done">{t("active")}</Lozenge> : <Lozenge>{t("inactive")}</Lozenge>}</TableCell>
                    <TableCell className="pr-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => adminSetAnnouncementActiveAction({ id: row.id, active: !row.active }),
                            row.active ? t("announcementDeactivated") : t("announcementActivated"),
                          )
                        }
                      >
                        {row.active ? t("deactivateAnnouncement") : t("activateAnnouncement")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
