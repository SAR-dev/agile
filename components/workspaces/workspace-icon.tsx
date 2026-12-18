"use client";

import { PRESET_ICONS } from "@/components/projects/project-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { presetOf } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";
import { uploadedWorkspaceIconSrc } from "@/lib/workspaces/icons";

/**
 * A workspace's tile: an uploaded image, the preset glyph stored in
 * `workspaces.icon_key` (`preset:<name>`), or the first two letters of its name on the
 * primary colour. Decorative: the caller names the link or heading beside it.
 */
export function WorkspaceIcon({
  workspaceId,
  initials,
  iconKey,
  className,
}: {
  /** Needed to build the uploaded-image URL; omitted where no workspace is in scope. */
  workspaceId?: string;
  initials: string;
  iconKey?: string | null;
  className?: string;
}) {
  const src = workspaceId ? uploadedWorkspaceIconSrc(workspaceId, iconKey) : null;
  const preset = presetOf(iconKey ?? null);
  const Glyph = preset ? PRESET_ICONS[preset] : null;
  return (
    <Avatar aria-hidden="true" className={cn("size-8 rounded-lg", className)}>
      {src ? <AvatarImage key={src} src={src} alt="" className="object-cover" /> : null}
      <AvatarFallback className="rounded-[inherit] bg-primary text-xs font-semibold text-primary-foreground">
        {Glyph ? <Glyph className="size-1/2" /> : initials}
      </AvatarFallback>
    </Avatar>
  );
}
