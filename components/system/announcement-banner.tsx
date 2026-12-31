"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { cn } from "@/lib/utils";

type Announcement = { id: string; message: string; kind: AnnouncementKind };

const ARROW =
  "flex size-6 shrink-0 items-center justify-center rounded-md outline-none hover:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring/40";

/**
 * Instance-wide strip; must not block or dismiss itself. It stays at the top of the window and publishes its
 * height as `--banner-height`, which full-height and sticky layout below it subtracts.
 */
export function AnnouncementBanner() {
  const t = useTranslations("system");
  const pathname = usePathname();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  // By id, so the choice survives the re-read on each navigation even when the list changes.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const count = announcements.length;
  const index = Math.max(
    0,
    announcements.findIndex((item) => item.id === selectedId),
  );
  const announcement = announcements[index];

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger, not read in the effect: re-read on every navigation because signing out is a client-side move and the root layout (with this strip) stays mounted, so a one-time fetch would keep the signed-in announcement visible on the sign-in pages.
  useEffect(() => {
    let active = true;
    fetch("/api/announcements/active")
      .then((response) => response.json())
      .then((data: { announcements?: Announcement[] }) => {
        if (!active) return;
        setAnnouncements(data.announcements ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname]);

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
  const step = (amount: number) => setSelectedId(announcements[(index + amount + count) % count]?.id ?? null);
  return (
    // The outer box is opaque so page content does not show through a tinted tone while scrolling.
    <div ref={ref} className="sticky top-0 z-40 bg-background">
      <div className={cn("flex items-center gap-2 px-4 text-sm", announcementToneClass(announcement.kind), count > 1 ? "py-1.5" : "py-2")}>
        {count > 1 ? (
          <button type="button" aria-label={t("previousAnnouncement")} className={ARROW} onClick={() => step(-1)}>
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <div role="status" className="min-w-0 flex-1 text-center break-words">
          {announcement.message}
        </div>
        {count > 1 ? (
          <>
            <span className="shrink-0 text-xs tabular-nums">{t("announcementPosition", { current: index + 1, total: count })}</span>
            <button type="button" aria-label={t("nextAnnouncement")} className={ARROW} onClick={() => step(1)}>
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
