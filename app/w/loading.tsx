import { PublicLoading } from "@/components/system/public-loading";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/** Workspace picker fallback while it streams. The brand navbar stays on screen. */
export default function WorkspacePickerLoading() {
  return (
    <PublicLoading>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </div>
      </div>
    </PublicLoading>
  );
}
