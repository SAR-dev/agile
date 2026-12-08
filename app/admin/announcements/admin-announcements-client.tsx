"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { adminCreateAnnouncementAction, adminSetAnnouncementActiveAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";

type Row = { id: string; message: string; kind: "info" | "warning" | "maintenance"; active: boolean; endsAt: string | null };

export function AdminAnnouncementsClient({ announcements }: { announcements: Row[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<Row["kind"]>("info");
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error?.message ?? "Action failed");
      else {
        toast.success(success);
        setMessage("");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          if (!message.trim()) return;
          run(() => adminCreateAnnouncementAction({ message, kind, endsAt: null }), "Announcement created");
        }}
      >
        <Input
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Message"
          aria-label="Announcement message"
        />
        <select
          aria-label="Announcement kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as Row["kind"])}
          className="h-8 rounded-lg border border-border bg-card px-2 text-sm"
        >
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="maintenance">Maintenance</option>
        </select>
        <Button type="submit" disabled={pending || !message.trim()}>
          Publish
        </Button>
      </form>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {announcements.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No announcements yet.</p> : null}
        {announcements.map((row) => (
          <div key={row.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{row.message}</p>
              <p className="text-xs text-muted-foreground">
                {row.kind}
                {row.endsAt ? ` · until ${row.endsAt}` : ""}
              </p>
            </div>
            {row.active ? <Lozenge tone="done">Active</Lozenge> : <Lozenge>Inactive</Lozenge>}
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => run(() => adminSetAnnouncementActiveAction({ id: row.id, active: !row.active }), "Announcement updated")}
            >
              {row.active ? "Deactivate" : "Activate"}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
