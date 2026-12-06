"use client";

import { Error500Page } from "@/components/system/error-500-page";

/** Next 16 passes `retry`; older runtimes call it `reset`. Both recover the same segment. */
function referenceId(error: unknown): string | undefined {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string") return error.digest;
  return undefined;
}

export default function ErrorPage({ error, retry, reset }: { error: unknown; retry: () => void; reset?: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      <Error500Page referenceId={referenceId(error)} onRetry={reset ?? retry} className="w-full max-w-lg" />
    </main>
  );
}
