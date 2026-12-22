"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";

type Props = {
  source: string;
  target: string;
  violated: boolean;
  canEdit: boolean;
  busy: boolean;
  onRemove: () => void;
  onClose: () => void;
};

/** Floating details for the selected arrow. Focus moves here; Escape gives it back to the arrow. */
export function LinkPanel({ source, target, violated, canEdit, busy, onRemove, onClose }: Props) {
  const t = useTranslations("roadmap");
  const ref = React.useRef<HTMLFieldSetElement>(null);
  React.useEffect(() => ref.current?.querySelector("button")?.focus(), []);
  const text = t(violated ? "linkViolatedLabel" : "linkLabel", { source, target });

  return (
    <fieldset
      ref={ref}
      aria-label={text}
      className="absolute bottom-3 left-1/2 z-30 m-0 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <span className={violated ? "text-destructive" : undefined}>{text}</span>
      {canEdit ? (
        <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onRemove}>
          {t("removeLink")}
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("closeLink")} onClick={onClose}>
        <X className="size-4" aria-hidden="true" />
      </Button>
    </fieldset>
  );
}
