import { getTranslations } from "next-intl/server";
import { PanelSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

export default async function PersonLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-5">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex items-center gap-4 rounded-lg border border-border bg-card p-4">
        <Skeleton className="size-16 shrink-0 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3 w-32" />
        </div>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
        <PanelSkeleton />
        <PanelSkeleton />
      </div>
    </div>
  );
}
