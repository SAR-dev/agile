import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/** Fallback while the list streams in; the shell is already on screen from the layout. */
export default async function TodosLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}
