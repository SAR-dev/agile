"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

type Props = {
  count: number;
  /** Changed cards the current filters do not show. */
  hidden: number;
  failed: number;
  submitting: boolean;
  onDiscard: () => void;
  onSubmit: () => void;
};

/** Bottom bar with the number of unsaved moves. */
export function PendingMovesBar({ count, hidden, failed, submitting, onDiscard, onSubmit }: Props) {
  const t = useTranslations("boardPage");
  return (
    <section
      data-slot="pending-moves-bar"
      aria-label={t("pendingBar")}
      className="sticky bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)] z-30 mx-auto flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-primary bg-popover px-4 py-2.5 text-sm shadow-lg"
    >
      <p role="status" className="flex flex-wrap items-center gap-x-2">
        <span className="font-semibold">{t("pendingCount", { count })}</span>
        {failed > 0 ? <span className="text-destructive">{t("pendingFailedCount", { count: failed })}</span> : null}
        {hidden > 0 ? <span className="text-muted-foreground">{t("pendingHidden", { count: hidden })}</span> : null}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={submitting} onClick={onDiscard}>
          {t("discard")}
        </Button>
        <Button type="button" size="sm" disabled={submitting} aria-busy={submitting || undefined} onClick={onSubmit}>
          {t("submit")}
        </Button>
      </div>
    </section>
  );
}
