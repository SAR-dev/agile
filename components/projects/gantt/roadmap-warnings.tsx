"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

export type Warning = { id: string; ticketKey: string; text: string };

/** Every scheduling problem in words, including ones on rows that are collapsed or filtered out. */
export function RoadmapWarnings({ warnings, onOpen }: { warnings: Warning[]; onOpen: (key: string, opener: HTMLElement) => void }) {
  const t = useTranslations("roadmap");
  if (warnings.length === 0) return null;
  return (
    <details className="rounded-lg border border-border bg-card text-xs">
      <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-1.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
        <TriangleAlert className="size-3.5 text-destructive" aria-hidden="true" />
        {t("warningsTitle", { count: warnings.length })}
      </summary>
      <ul className="max-h-32 overflow-auto border-t border-border p-1">
        {warnings.map((warning) => (
          <li key={warning.id}>
            <button
              type="button"
              className="w-full rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              onClick={(event) => onOpen(warning.ticketKey, event.currentTarget)}
            >
              {warning.text}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
