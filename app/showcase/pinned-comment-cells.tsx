import { useTranslations } from "next-intl";
import { PinnedComment } from "@/components/comments/pinned-comment";
import { Cell } from "./variant-cell";

export function PinnedCommentCells() {
  const tv = useTranslations("showcase.variants");
  return (
    <Cell caption="pinned" className="w-full max-w-sm">
      <PinnedComment name="Sam Lee" pinnedAt="2026-01-03T00:00:00.000Z">
        <p className="py-3 text-sm">{tv("pinnedCommentSample")}</p>
      </PinnedComment>
    </Cell>
  );
}
