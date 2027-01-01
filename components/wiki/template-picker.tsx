"use client";

import { FileText, GitBranch, type LucideIcon, Map as MapIcon, Search, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type WikiTemplate = {
  id: string;
  title: string;
  description: string;
  icon?: "page" | "meeting" | "decision" | "roadmap";
  /** Wave 0 extension: ticket templates sit beside wiki templates. */
  kind?: "wiki" | "ticket";
};

export type TemplateKind = "wiki" | "ticket";

const ICONS: Record<NonNullable<WikiTemplate["icon"]>, LucideIcon> = {
  page: FileText,
  meeting: Users,
  decision: GitBranch,
  roadmap: MapIcon,
};

type TemplatePickerProps = {
  templates: WikiTemplate[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Wave 0 extension: show the wiki/ticket kind tabs (auto-on when both kinds are present). */
  showKindTabs?: boolean;
  kind?: TemplateKind;
  onKindChange?: (kind: TemplateKind) => void;
  /** Wave 0 extension: "save as template" action, rendered only when wired. */
  onSaveAsTemplate?: () => void;
  className?: string;
};

export function TemplatePicker({
  templates,
  selectedId,
  onSelect,
  showKindTabs,
  kind,
  onKindChange,
  onSaveAsTemplate,
  className,
}: TemplatePickerProps) {
  const t = useTranslations("wiki");
  const tw = useTranslations("sharedUi.template");
  const [query, setQuery] = React.useState("");
  const [internalKind, setInternalKind] = React.useState<TemplateKind>("wiki");
  const activeKind = kind ?? internalKind;
  const hasBothKinds =
    templates.some((template) => template.kind === "ticket") && templates.some((template) => (template.kind ?? "wiki") === "wiki");
  const tabsVisible = showKindTabs ?? hasBothKinds;
  const visible = templates.filter(
    (template) =>
      (!tabsVisible || (template.kind ?? "wiki") === activeKind) &&
      `${template.title} ${template.description}`.toLowerCase().includes(query.toLowerCase()),
  );
  const pickKind = (next: TemplateKind) => {
    setInternalKind(next);
    onKindChange?.(next);
  };

  return (
    <div data-slot="template-picker" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-32 flex-1">
          <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
          <Input
            aria-label={t("searchTemplates")}
            placeholder={t("searchTemplatesPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-8"
          />
        </div>
        {onSaveAsTemplate ? (
          <Button type="button" variant="ghost" onClick={onSaveAsTemplate}>
            {tw("saveAsTemplate")}
          </Button>
        ) : null}
      </div>
      {tabsVisible ? (
        <div className="flex items-center gap-1" role="tablist" aria-label={tw("wikiKind")}>
          {(["wiki", "ticket"] as TemplateKind[]).map((candidate) => (
            <button
              key={candidate}
              type="button"
              role="tab"
              aria-selected={candidate === activeKind}
              onClick={() => pickKind(candidate)}
              className={cn(
                "h-7 rounded-md px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40",
                candidate === activeKind ? "bg-primary-subtle text-primary-strong" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {candidate === "wiki" ? tw("wikiKind") : tw("ticketKind")}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {visible.map((template) => {
          const Icon = ICONS[template.icon ?? "page"];
          const isSelected = selectedId === template.id;
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect?.(template.id)}
              className={cn(
                "flex items-start gap-2 rounded-lg border border-border p-3 text-left transition-colors hover:bg-accent",
                isSelected && "border-primary bg-primary-subtle",
              )}
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{template.title}</span>
                <span className="block text-xs text-muted-foreground">{template.description}</span>
              </span>
            </button>
          );
        })}
        {onSelect ? (
          <button
            type="button"
            aria-pressed={selectedId === "blank"}
            onClick={() => onSelect("blank")}
            className={cn(
              "flex items-start gap-2 rounded-lg border border-border p-3 text-left transition-colors hover:bg-accent",
              selectedId === "blank" && "border-primary bg-primary-subtle",
            )}
          >
            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{t("blankPage")}</span>
            </span>
          </button>
        ) : null}
        {visible.length === 0 ? <p className="text-sm text-muted-foreground">{t("noTemplatesMatch", { query })}</p> : null}
      </div>
    </div>
  );
}
