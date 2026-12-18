"use client";

import { useLinkStatus } from "next/link";

/**
 * Two-pixel bar across the top of the window while the link that contains it is
 * navigating. `useLinkStatus` only reports on its own `<Link>`, so the nav surfaces
 * (rail, sidebar, phone tabs) each mount one; route-level `loading.tsx` still carries
 * the page itself.
 */
export function NavProgress() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden="true" className="fixed inset-x-0 top-0 z-[60] h-0.5 bg-primary shadow-[0_1px_4px_var(--primary)]" />;
}
