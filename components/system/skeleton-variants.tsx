import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type SkeletonVariantProps = { className?: string };

/** One dense table/list row: avatar, two text bars, trailing action. */
function RowSkeleton({ className }: SkeletonVariantProps) {
  return (
    <div data-slot="row-skeleton" aria-hidden="true" className={cn("flex h-8 items-center gap-2", className)}>
      <Skeleton className="size-5 shrink-0 rounded-full" />
      <Skeleton className="h-3 w-40 min-w-0 shrink" />
      <Skeleton className="h-3 w-16 min-w-0 shrink" />
      <Skeleton className="ml-auto h-7 w-16 shrink-0 rounded-md" />
    </div>
  );
}

/** Board/ticket card placeholder. */
function CardSkeleton({ className }: SkeletonVariantProps) {
  return (
    <div
      data-slot="card-skeleton"
      aria-hidden="true"
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}
    >
      <div className="flex items-center gap-2">
        <Skeleton className="size-4 rounded-full" />
        <Skeleton className="h-3 w-16" />
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-5 w-14 rounded-md" />
        <Skeleton className="h-5 w-12 rounded-md" />
      </div>
    </div>
  );
}

/** Panel placeholder with a header and several rows. */
function PanelSkeleton({ className }: SkeletonVariantProps) {
  return (
    <div
      data-slot="panel-skeleton"
      aria-hidden="true"
      className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-4", className)}
    >
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-3 w-2/3" />
      <div className="mt-1 flex flex-col gap-2 border-t border-border pt-3">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton className="w-4/5" />
        <RowSkeleton className="w-2/3" />
      </div>
    </div>
  );
}

export { CardSkeleton, PanelSkeleton, RowSkeleton };
