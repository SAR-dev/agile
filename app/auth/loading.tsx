import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/** Auth segment fallback while the magic-link page streams. */
export default async function AuthLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-1 items-center justify-center p-5">
      <span className="sr-only">{t("loading")}</span>
      <div className="mx-auto flex w-full max-w-sm flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-3 w-56 max-w-full" />
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-8 w-full rounded-lg" />
      </div>
    </div>
  );
}
