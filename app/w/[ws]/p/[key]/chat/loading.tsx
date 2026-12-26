import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/** Fallback for the project chat page; the shell is already on screen from the layout. */
export default async function ProjectChatLoading() {
  const t = await getTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-5">
      <Skeleton className="h-3 w-56" />
      <div className="flex flex-col gap-2 border-b border-border pb-3">
        <Skeleton className="h-7 w-40" />
      </div>
      <Skeleton className="h-[70vh] w-full rounded-lg" />
      <span className="sr-only">{t("loading")}</span>
    </div>
  );
}
