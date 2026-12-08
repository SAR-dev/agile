"use client";

import { useEffect, useState } from "react";

type Announcement = { message: string; kind: "info" | "warning" | "maintenance" };

/** Instance-wide strip; must not block or dismiss itself. */
export function AnnouncementBanner() {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/announcements/active")
      .then((response) => response.json())
      .then((data: { announcement?: Announcement | null }) => {
        if (active) setAnnouncement(data.announcement ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!announcement) return null;
  const tone =
    announcement.kind === "maintenance"
      ? "bg-muted text-muted-foreground"
      : announcement.kind === "warning"
        ? "bg-danger-subtle text-danger-strong"
        : "bg-primary-subtle text-primary-strong";

  return (
    <div role="status" className={`px-4 py-2 text-center text-sm ${tone}`}>
      {announcement.message}
    </div>
  );
}
