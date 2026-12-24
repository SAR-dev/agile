"use client";

import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Query syntax, so never translated. */
const EXAMPLES = ["assignee:me", 'status:"In progress"', "label:api", "priority:high", "due:overdue", "parent:DEMO-12", "key:DEMO-42"];

/** The (?) beside the search box: example queries. */
export function SearchHelp() {
  const t = useTranslations("ticketsPage");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("searchHelp")} title={t("searchHelp")}>
          <CircleHelp className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-64 flex-col gap-2 text-sm">
        <p className="text-muted-foreground">{t("searchHelpText")}</p>
        <ul className="flex flex-col gap-1 font-mono text-xs">
          {EXAMPLES.map((example) => (
            <li key={example}>{example}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
