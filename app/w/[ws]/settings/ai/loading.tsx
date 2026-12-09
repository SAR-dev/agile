import { Skeleton } from "@/components/ui/skeleton";

/** Fallback for the AI settings page; the shell is already on screen from the layout. */
export default function AiSettingsLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <div className="flex flex-col gap-2 border-b border-border pb-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-3 w-56" />
      </div>
      <Skeleton className="h-72 w-full rounded-lg" />
    </div>
  );
}
