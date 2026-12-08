"use client";

import { useState } from "react";
import { adminCreateAnnouncementAction, adminSetAnnouncementActiveAction } from "@/app/actions/admin";
import { ANNOUNCEMENT_KIND_LABEL, type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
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
            "Announcement published",
            () => setMessage(""),
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-message" className="text-xs font-medium">
              Announcement message
            </Label>
            <Input
              id="announcement-message"
              value={message}
              maxLength={MAX_LENGTH}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Planned maintenance tonight at 22:00 UTC"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-kind" className="text-xs font-medium">
              Style
            </Label>
            <Select value={kind} onValueChange={(value) => setKind(value as AnnouncementKind)}>
              <SelectTrigger id="announcement-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(ANNOUNCEMENT_KIND_LABEL) as AnnouncementKind[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {ANNOUNCEMENT_KIND_LABEL[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {trimmed ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium">Preview</span>
            <div aria-hidden="true" className={cn("rounded-lg px-4 py-2 text-center text-sm", announcementToneClass(kind))}>
              {trimmed}
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Shows to every signed-in user until you deactivate it. Only one announcement shows at a time.
          </p>
          <Button type="submit" disabled={pending || !trimmed}>
            Publish
          </Button>
        </div>
      </form>

      <section aria-labelledby="history-heading" className="flex flex-col gap-2">
        <h2 id="history-heading" className="text-lg font-semibold">
          History
        </h2>
        {announcements.length === 0 ? (
          <EmptyState title="No announcements yet. Publish one above and it appears at the top of the app." />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-3">Message</TableHead>
                  <TableHead>Style</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-3 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {announcements.map((row) => (
                  <TableRow key={row.id} className="h-12">
                    <TableCell className="max-w-0 min-w-52 pl-3 whitespace-normal">
                      <p className="line-clamp-2 text-sm">{row.message}</p>
                      {row.endsAt ? <p className="text-xs text-muted-foreground">Until {row.endsAt}</p> : null}
                    </TableCell>
                    <TableCell>
                      <Lozenge tone={KIND_TONE[row.kind]}>{ANNOUNCEMENT_KIND_LABEL[row.kind]}</Lozenge>
                    </TableCell>
                    <TableCell>{row.active ? <Lozenge tone="done">Active</Lozenge> : <Lozenge>Inactive</Lozenge>}</TableCell>
                    <TableCell className="pr-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => adminSetAnnouncementActiveAction({ id: row.id, active: !row.active }),
                            row.active ? "Announcement deactivated" : "Announcement activated",
                          )
                        }
                      >
                        {row.active ? "Deactivate" : "Activate"}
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
