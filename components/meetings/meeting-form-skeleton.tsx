import { getTranslations } from "next-intl/server";
import { CardSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/** Page fallback for the new and edit meeting pages: the header, the field card and the attendees card. */
export async function MeetingFormSkeleton() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2 border-b border-border pb-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-3 w-32" />
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2" data-slot="meeting-form-skeleton">
          <Skeleton className="h-8 w-full sm:col-span-2" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
        <CardSkeleton />
      </div>
      <div className="flex justify-end gap-2">
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
      </div>
    </div>
  );
}
