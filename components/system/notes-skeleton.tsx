import { Skeleton } from "@/components/ui/skeleton";

/**
 * Column-shaped placeholder for Notes (the Phase 2 exception to `PageSkeleton`):
 * the 280px list column (the saved/resizable default) beside the editor area,
 * at the same heights as the real page.
 */
export function NotesSkeleton({ label }: { label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="flex h-[calc(100dvh-var(--banner-height)-44px)]">
      {label ? <span className="sr-only">{label}</span> : null}
      <div className="w-[280px] shrink-0 border-r border-border">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="ml-auto size-7 rounded-md" />
        </div>
        <div className="border-b border-border p-2">
          <Skeleton className="h-8 w-full rounded-lg" />
        </div>
        <div className="flex flex-col gap-3 p-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>
      <div className="min-w-0 flex-1 p-5">
        <Skeleton className="h-8 max-w-md" />
        <Skeleton className="mt-6 h-64 w-full" />
      </div>
    </div>
  );
}
