"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

/**
 * Lets a page with unsaved work hold back in-app navigation that does not come
 * from a link click (command palette, keyboard shortcuts).
 */
type LeaveGuard = (href: string, proceed: () => void) => boolean;

let guard: LeaveGuard | null = null;

export function setLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

export function guardedNavigate(href: string, proceed: () => void): void {
  if (!guard?.(href, proceed)) proceed();
}

/** `router.push` behind the guard: a page with unsaved work may hold the navigation. */
export function useGuardedNavigate() {
  const router = useRouter();
  return React.useCallback((href: string) => guardedNavigate(href, () => router.push(href)), [router]);
}
