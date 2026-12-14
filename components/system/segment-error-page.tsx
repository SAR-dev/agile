"use client";

import { Error500Page } from "@/components/system/error-500-page";

/** Next 16 passes `retry`; older runtimes call it `reset`. Both recover the same segment. */
function referenceId(error: unknown): string | undefined {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string") return error.digest;
  return undefined;
}

/**
 * Error surface for a route segment inside the app shell (workspace,
 * account, admin): the layout — rail, sidebar, topbar — stays mounted and
 * only the page area is replaced, because the segment's error.tsx renders
 * inside its layout. The shared root error page additionally renders the
 * public navbar instead.
 */
export function SegmentErrorPage({
  error,
  retry,
  reset,
  homeHref = "/w",
}: {
  error: unknown;
  retry: () => void;
  reset?: () => void;
  homeHref?: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <Error500Page referenceId={referenceId(error)} onRetry={reset ?? retry} homeHref={homeHref} className="w-full max-w-lg" />
    </div>
  );
}
