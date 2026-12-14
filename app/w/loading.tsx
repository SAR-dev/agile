import { getTranslations } from "next-intl/server";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/** Workspace picker fallback while it streams. */
export default async function WorkspacePickerLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-xl flex-col gap-4 p-5">
      <span className="sr-only">{t("loading")}</span>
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
  );
}
