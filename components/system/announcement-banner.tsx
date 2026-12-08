"use client";

import { useEffect, useState } from "react";
import { type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { cn } from "@/lib/utils";

type Announcement = { message: string; kind: AnnouncementKind };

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
  return (
    <div role="status" className={cn("px-4 py-2 text-center text-sm", announcementToneClass(announcement.kind))}>
      {announcement.message}
    </div>
  );
}
