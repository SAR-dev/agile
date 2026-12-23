"use client";

import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";

/**
 * Two-pixel bar across the top of the window while the link that contains it is
 * navigating. `useLinkStatus` only reports on its own `<Link>`, so the nav surfaces
 * (rail, sidebar, phone tabs) each mount one; route-level `loading.tsx` still carries
 * the page itself. Portaled to `<body>`: the sticky shell columns each form a
 * stacking context, which would leave the bar underneath the columns after them.
 */
export function NavProgress() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return createPortal(
    <span aria-hidden="true" className="fixed inset-x-0 top-0 z-[60] h-0.5 bg-primary shadow-[0_1px_4px_var(--primary)]" />,
    document.body,
  );
}
