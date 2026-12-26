"use client";

import * as React from "react";

/**
 * With Cache Components, Next.js hides a page you navigate away from instead of unmounting it, so
 * form state survives. Sign-in forms must not: this remounts its children when the page is hidden,
 * clearing typed emails, codes, errors and countdowns.
 */
export function ResetOnLeave({ children }: { children: React.ReactNode }) {
  const [visit, setVisit] = React.useState(0);
  // Layout effects are cleaned up when the page is hidden, not only on unmount.
  React.useLayoutEffect(() => () => setVisit((current) => current + 1), []);
  return <React.Fragment key={visit}>{children}</React.Fragment>;
}
