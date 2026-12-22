import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Width of the right rail next to the 760px reading column. Reserved on every wiki page, even
 * where the rail is empty (the editor), so a title sits at the same x-position in view and edit.
 * At a 1280px viewport the shell leaves about 1008px of content: 20 + 760 + 24 + 160 + 20 = 984.
 */
export const WIKI_RAIL_WIDTH = "w-40";

type WikiPageFrameProps = {
  children: React.ReactNode;
  /** The Outline on view pages; omitted in the editor, which keeps the space free. */
  rail?: React.ReactNode;
  /** Lets the column grow past 760px (the editor's full-width toggle). */
  fullWidth?: boolean;
  className?: string;
};

/** The shared page frame of the wiki: a centered 760px reading column with a right rail from `xl`. */
export function WikiPageFrame({ children, rail, fullWidth = false, className }: WikiPageFrameProps) {
  return (
    <div
      data-slot="wiki-page-frame"
      className={cn(
        "mx-auto flex w-full items-start justify-center gap-6 px-4 py-6 md:px-5",
        fullWidth ? "max-w-none" : "max-w-[984px]",
        className,
      )}
    >
      <div data-slot="wiki-page-column" className={cn("min-w-0 flex-1", !fullWidth && "max-w-[760px]")}>
        {children}
      </div>
      <aside className={cn("sticky top-[calc(1.5rem+var(--banner-height))] hidden shrink-0 xl:block", WIKI_RAIL_WIDTH)}>{rail}</aside>
    </div>
  );
}
