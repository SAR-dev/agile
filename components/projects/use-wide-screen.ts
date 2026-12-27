"use client";

import * as React from "react";

/** From 768px the chat docks beside the page, and the full screen chat keeps history in view. */
const WIDE_QUERY = "(min-width: 48rem)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia?.(WIDE_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const isWide = () => Boolean(window.matchMedia?.(WIDE_QUERY).matches);

export function useWideScreen(): boolean {
  return React.useSyncExternalStore(subscribe, isWide, () => false);
}
