"use client";

import { useEffect, useRef, useState } from "react";
import { type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { cn } from "@/lib/utils";

type Announcement = { message: string; kind: AnnouncementKind };

/**
 * Instance-wide strip; must not block or dismiss itself. It stays at the top of the window and publishes its
 * height as `--banner-height`, which full-height and sticky layout below it subtracts.
 */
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

  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!announcement || !element) return;
    const root = document.documentElement;
    // Measured, not fixed: a long message wraps, more so on a narrow window.
    const observer = new ResizeObserver(() => root.style.setProperty("--banner-height", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--banner-height");
    };
  }, [announcement]);

  if (!announcement) return null;
  return (
    // The outer box is opaque so page content does not show through a tinted tone while scrolling.
    <div ref={ref} className="sticky top-0 z-40 bg-background">
      <div role="status" className={cn("px-4 py-2 text-center text-sm break-words", announcementToneClass(announcement.kind))}>
        {announcement.message}
      </div>
    </div>
  );
}
