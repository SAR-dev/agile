"use client";

import { usePathname } from "next/navigation";
import type * as React from "react";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";

/** Paths drawn inside the app shell. `/w` itself (the picker) and the wiki print view are bare pages. */
const SHELL_PATH = /^\/(w\/[^/]+|account|admin|notes|feedback)(\/|$)/;

/**
 * For the `loading.tsx` files that sit above the shell layouts. They also show while
 * navigating from one area to another, so a signed-in destination keeps the shell's
 * columns and top bar; `children` is the public-page loader for everything else.
 */
export function AreaLoading({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  return SHELL_PATH.test(pathname) && !pathname.endsWith("/print") ? <ShellSkeleton /> : children;
}
