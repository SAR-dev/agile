"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

/**
 * Lets a page with unsaved work hold back in-app navigation that does not come
 * from a link click (command palette, keyboard shortcuts).
 */
type LeaveGuard = (href: string, proceed: () => void) => boolean;

/** Newest last: several forms can hold unsaved work at once, and each releases only its own. */
const guards: LeaveGuard[] = [];
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setLeaveGuard(next: LeaveGuard): () => void {
  guards.push(next);
  notify();
  return () => {
    const index = guards.lastIndexOf(next);
    if (index >= 0) guards.splice(index, 1);
    notify();
  };
}

export function guardedNavigate(href: string, proceed: () => void): void {
  if (!guards.at(-1)?.(href, proceed)) proceed();
}

/** `router.push` behind the guard: a page with unsaved work may hold the navigation. */
export function useGuardedNavigate() {
  const router = useRouter();
  return React.useCallback((href: string) => guardedNavigate(href, () => router.push(href)), [router]);
}

/** True while a page holds unsaved work, for controls outside that page's tree. */
export function useHasUnsavedWork(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => guards.length > 0,
    () => false,
  );
}
