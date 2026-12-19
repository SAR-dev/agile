import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

const ROWS = [
  { id: "a", width: 72 },
  { id: "b", width: 56 },
  { id: "c", width: 64 },
  { id: "d", width: 48 },
  { id: "e", width: 60 },
] as const;

/** Holds the sidebar's place until the space layout has registered the page tree. */
export function PageTreeSkeleton() {
  const t = useTranslations("wiki");
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-1.5 px-2.5">
      <span className="sr-only">{t("treeLoading")}</span>
      {ROWS.map((row, index) => (
        <Skeleton
          key={row.id}
          aria-hidden="true"
          className="h-5"
          style={{ width: `${row.width}%`, marginLeft: index % 3 === 1 ? 14 : 0 }}
        />
      ))}
    </div>
  );
}
