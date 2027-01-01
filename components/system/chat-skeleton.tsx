import { Skeleton } from "@/components/ui/skeleton";

/**
 * Column-shaped placeholder for the full-screen chat (the Phase 2 exception to
 * `PageSkeleton`): the same history column and `h-11` header as the real page.
 * Shared by the route's `loading.tsx`, `ShellSkeleton` and the client loader.
 */
export function ChatSkeleton({ label }: { label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="flex min-h-0 min-w-0 flex-1 bg-card">
      <div className="hidden w-[280px] shrink-0 flex-col gap-3 border-r border-border bg-sidebar p-3 md:flex">
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-7 w-2/3" />
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-8 w-full rounded-md" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <Skeleton className="h-7 w-48 max-w-full" />
          <div className="flex shrink-0 items-center gap-1">
            <Skeleton className="size-7 rounded-md" />
            <Skeleton className="size-7 rounded-md" />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 sm:px-5">
          <Skeleton className="ml-auto h-9 w-2/3" />
          <Skeleton className="h-24 w-4/5" />
          <Skeleton className="h-16 w-3/4" />
        </div>
        <div className="shrink-0 px-3 py-3 sm:px-4">
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </div>
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
