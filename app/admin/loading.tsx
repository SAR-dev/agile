import { useTranslations } from "next-intl";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/** Fallback for every `/admin/*` page; the shell is already on screen from the layout. */
export default function AdminLoading() {
  const t = useTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2 border-b border-border pb-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-3 w-56" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {["a", "b", "c", "d"].map((id) => (
          <Skeleton key={id} className="h-[84px] rounded-lg" />
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
