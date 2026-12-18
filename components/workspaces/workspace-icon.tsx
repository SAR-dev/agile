"use client";

import { PRESET_ICONS } from "@/components/projects/project-icon";
import { presetOf } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

/**
 * A workspace's tile: the preset glyph stored in `workspaces.icon_key` (`preset:<name>`), or the first two
 * letters of its name on the primary colour. Decorative: the caller names the link or heading beside it.
 */
export function WorkspaceIcon({ initials, iconKey, className }: { initials: string; iconKey?: string | null; className?: string }) {
  const preset = presetOf(iconKey ?? null);
  const Glyph = preset ? PRESET_ICONS[preset] : null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground",
        className,
      )}
    >
      {Glyph ? <Glyph className="size-1/2" /> : initials}
    </span>
  );
}
