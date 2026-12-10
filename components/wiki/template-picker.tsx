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
};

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
  className?: string;
};

export function TemplatePicker({ templates, selectedId, onSelect, className }: TemplatePickerProps) {
  const t = useTranslations("wiki");
  const [query, setQuery] = React.useState("");
  const visible = templates.filter((template) => `${template.title} ${template.description}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <div data-slot="template-picker" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
          <Input
            aria-label={t("searchTemplates")}
            placeholder={t("searchTemplatesPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-8"
          />
        </div>
        <Button type="button" variant="secondary" onClick={() => onSelect?.("blank")}>
          {t("blankPage")}
        </Button>
      </div>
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
        {visible.length === 0 ? <p className="text-sm text-muted-foreground">{t("noTemplatesMatch", { query })}</p> : null}
      </div>
    </div>
  );
}
