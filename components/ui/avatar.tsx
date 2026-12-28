"use client";

import { Avatar as AvatarPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** Soft avatar palette (Warm Paper). Pick by hashing the user id so a person keeps one color. */
const AVATAR_TINTS = ["bg-avatar-1", "bg-avatar-2", "bg-avatar-3", "bg-avatar-4", "bg-avatar-5", "bg-avatar-6"] as const;

function avatarTint(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

function Avatar({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Root>) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn("relative flex size-6 shrink-0 overflow-hidden rounded-full", className)}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return <AvatarPrimitive.Image data-slot="avatar-image" className={cn("aspect-square size-full", className)} {...props} />;
}

function AvatarFallback({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn("flex size-full items-center justify-center rounded-full text-[11px] font-semibold text-foreground", className)}
      {...props}
    />
  );
}

/** Convenience: avatar from a user's name (and optional image). */
function UserAvatar({
  name,
  src,
  id,
  className,
  nativeTitle = true,
}: {
  name: string;
  src?: string | null | undefined;
  id?: string;
  className?: string;
  /** Off where a tooltip already names the person. */
  nativeTitle?: boolean;
}) {
  return (
    <Avatar className={className} title={nativeTitle ? name : undefined}>
      {src ? <AvatarImage src={src} alt={name} /> : null}
      <AvatarFallback className={avatarTint(id ?? name)}>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

export { Avatar, AvatarFallback, AvatarImage, avatarTint, initials, UserAvatar };
