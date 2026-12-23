import { useTranslations } from "next-intl";
import { ClosedByLine } from "@/components/comments/closed-by-line";
import { ClosedThreadsSummary } from "@/components/comments/closed-threads-summary";
import { Cell } from "./variant-cell";

const noop = () => undefined;

export function ClosedThreadsCells() {
  const tv = useTranslations("showcase.variants");
  return (
    <>
      <Cell caption="open=false" className="w-full max-w-sm">
        <ClosedThreadsSummary count={2} open={false} onToggle={noop} />
      </Cell>
      <Cell caption="open, hasMore" className="w-full max-w-sm">
        <ClosedThreadsSummary count={25} open hasMore onToggle={noop} onLoadMore={noop}>
          <p className="py-2 text-sm text-muted-foreground">{tv("closedThreadSample")}</p>
          <ClosedByLine name="Sam Lee" closedAt="2026-01-03T00:00:00.000Z" />
        </ClosedThreadsSummary>
      </Cell>
      <Cell caption="loading" className="w-full max-w-sm">
        <ClosedThreadsSummary count={1} open loading onToggle={noop} />
      </Cell>
    </>
  );
}
