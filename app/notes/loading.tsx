import { Skeleton } from "@/components/ui/skeleton";

export default function NotesLoading() {
  return (
    <div className="flex h-[calc(100dvh-var(--banner-height)-44px)]">
      <div className="w-[280px] shrink-0 border-r border-border p-3">
        <Skeleton className="h-8 w-full" />
        <div className="mt-4 flex flex-col gap-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>
      <div className="flex-1 p-5">
        <Skeleton className="h-8 max-w-md" />
        <Skeleton className="mt-6 h-64 w-full" />
      </div>
    </div>
  );
}
