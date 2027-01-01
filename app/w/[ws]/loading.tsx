import { getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { CardSkeleton, RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Page-level fallback for everything under `/w/[ws]`. The shell (rail, sidebar, top bar)
 * is rendered by the layout and stays on screen; this stands in for the page that is
 * still streaming so navigation always shows feedback.
 */
export default async function WorkspaceLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">{t("loading")}</span>
      <div className="border-b border-border">
        <div className="flex w-full max-w-page items-start justify-between gap-3 px-5 pb-3">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-52" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </div>
      <PageBody>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </div>
      </PageBody>
    </div>
  );
}
