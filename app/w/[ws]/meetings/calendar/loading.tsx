import { Skeleton } from "@/components/ui/skeleton";

/** Fallback while the calendar streams in; the shell is already on screen from the layout. */
export default function MeetingsCalendarLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5" aria-busy="true">
      <Skeleton className="h-9 w-48" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full max-w-md" />
        <Skeleton className="h-8 w-full max-w-xl" />
        <Skeleton className="h-96 w-full" />
      </div>
    </div>
  );
}
