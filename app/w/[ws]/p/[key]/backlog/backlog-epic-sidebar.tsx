"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type Props = {
  epics: string[];
  epic: string;
  onSelect: (epic: string) => void;
};

/** The epic rail beside the sections; picking one narrows the list, "" shows all. */
export function BacklogEpicSidebar({ epics, epic, onSelect }: Props) {
  const t = useTranslations("backlog");
  const tn = useTranslations("nav");
  return (
    <aside className="hidden w-44 shrink-0 flex-col gap-0.5 border-r border-border pr-3 md:flex">
      <span className="pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{tn("epics")}</span>
      <button
        type="button"
        onClick={() => onSelect("")}
        className={cn("h-7 rounded-md px-2 text-left text-sm hover:bg-accent", !epic && "bg-primary-subtle text-primary-strong")}
      >
        {t("allEpics")}
      </button>
      {epics.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => onSelect(name)}
          className={cn(
            "h-7 truncate rounded-md px-2 text-left text-sm hover:bg-accent",
            epic === name && "bg-primary-subtle text-primary-strong",
          )}
        >
          {name}
        </button>
      ))}
    </aside>
  );
}
