import { useTranslations } from "next-intl";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

const RAIL_ITEMS = ["a", "b", "c", "d", "e", "f", "g"];
const SIDEBAR_ITEMS = ["a", "b", "c", "d", "e", "f"];

/**
 * What the person sees while a shell layout (`app/w/[ws]/layout.tsx`, `app/account/layout.tsx`,
 * `app/admin/layout.tsx`) is still resolving the session and workspace. A `loading.tsx` cannot
 * cover that gap: it only wraps the page below its layout, so on a first or hard load the
 * layout suspends into a parent fallback that has no rail, sidebar or top bar.
 *
 * It mirrors `AppShell` geometry (52px rail on phones, 180px from 768px and 52px again from 1024px; 52px/220px sidebar, 44px top bar) so the real
 * shell replaces it without the page jumping.
 */
export function ShellSkeleton({ rail = true }: { /** Admin has no rail. */ rail?: boolean }) {
  const t = useTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="flex min-h-[calc(100dvh-var(--banner-height))] bg-background">
      <span className="sr-only">{t("loading")}</span>
      <div className={rail ? "sticky top-[var(--banner-height)] h-[calc(100dvh-var(--banner-height))] shrink-0 self-start" : "hidden"}>
        <div
          aria-hidden="true"
          data-slot="shell-skeleton-rail"
          className="flex h-full w-[52px] flex-col items-center gap-1.5 border-r border-border bg-rail py-2.5 md:w-[180px] md:bg-sidebar lg:w-[52px]"
        >
          <Skeleton className="mb-2.5 size-8 rounded-lg" />
          {RAIL_ITEMS.map((id) => (
            <Skeleton key={id} className="size-[34px] rounded-lg" />
          ))}
          <div className="flex-1" />
          <Skeleton className="size-[34px] rounded-lg" />
          <Skeleton className="size-[26px] rounded-full" />
        </div>
      </div>
      <div className="sticky top-[var(--banner-height)] hidden h-[calc(100dvh-var(--banner-height))] self-start md:flex">
        <div
          aria-hidden="true"
          data-slot="shell-skeleton-sidebar"
          className="flex h-full w-[52px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-border bg-sidebar px-2 py-3.5 lg:w-[220px] lg:items-stretch lg:px-2.5"
        >
          <Skeleton className="mx-2 mb-2.5 hidden h-4 w-28 lg:block" />
          {SIDEBAR_ITEMS.map((id) => (
            <Skeleton key={id} className="size-8 lg:h-[30px] lg:w-full" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          data-slot="shell-skeleton-topbar"
          className="sticky top-[var(--banner-height)] z-30 flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background px-3 md:gap-3 md:px-5"
        >
          <Skeleton className="h-3 w-40" />
          <div className="flex-1" />
          <Skeleton className="size-[30px] lg:w-60" />
          <Skeleton className="h-8 w-8 sm:w-28" />
        </div>
        <div aria-hidden="true" className="h-10 shrink-0 border-b border-border bg-sidebar md:hidden" />
        <main className="min-w-0 flex-1">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
            <div className="flex flex-col gap-2 border-b border-border pb-3">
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
        </main>
      </div>
    </div>
  );
}
