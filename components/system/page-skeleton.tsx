import { getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { RowSkeleton } from "./skeleton-variants";

/**
 * The one page placeholder inside the shell: same geometry as a real page —
 * `h-14` header with a full-width divider, then `PageBody` (`p-5`, `max-w-page`)
 * holding one card of five rows. Chat and Notes are the only exceptions.
 */
export function PageSkeletonBody({ label }: { label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite">
      {label ? <span className="sr-only">{label}</span> : null}
      <div className="flex h-14 items-center border-b border-border">
        <div className="flex h-full w-full max-w-page items-center gap-3 px-5">
          <Skeleton className="h-6 w-48 max-w-full" />
          <Skeleton className="ml-auto h-8 w-24 shrink-0 rounded-lg" />
        </div>
      </div>
      <PageBody>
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

/** Server wrapper that supplies the localized loading label. */
export async function PageSkeleton() {
  const t = await getTranslations("common");
  return <PageSkeletonBody label={t("loading")} />;
}
