"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "__all__";

type Option = { value: string; label: string };

/** Shared report filters (project, type, assignee, date range) as URL params, so views are shareable. */
function ReportFilterBar({
  workspaceSlug,
  projects,
  types,
  people,
  initial,
  view,
  onApply,
}: {
  workspaceSlug: string;
  projects: Option[];
  types: Option[];
  people: Option[];
  initial: { project: string; type: string; assignee: string; from: string; to: string };
  /** Current report view, kept in the URL when filters are applied. */
  view?: string;
  /** Showcase-only: intercept the submit instead of navigating. */
  onApply?: (next: typeof initial) => void;
}) {
  const router = useRouter();
  const t = useTranslations("reports");
  const [project, setProject] = React.useState(initial.project || ALL);
  const [type, setType] = React.useState(initial.type || ALL);
  const [assignee, setAssignee] = React.useState(initial.assignee || ALL);
  const [from, setFrom] = React.useState(initial.from);
  const [to, setTo] = React.useState(initial.to);

  const apply = (event: React.FormEvent) => {
    event.preventDefault();
    const next = {
      project: project === ALL ? "" : project,
      type: type === ALL ? "" : type,
      assignee: assignee === ALL ? "" : assignee,
      from,
      to,
    };
    if (onApply) {
      onApply(next);
      return;
    }
    const params = new URLSearchParams();
    // Keep the selected report: applying filters should not bounce back to the default view.
    if (view) params.set("view", view);
    if (next.project) params.set("project", next.project);
    if (next.type) params.set("type", next.type);
    if (next.assignee) params.set("assignee", next.assignee);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    router.push(`/w/${workspaceSlug}/reports${params.size ? `?${params}` : ""}`);
  };

  const field = (id: string, label: string, value: string, options: Option[], onChange: (value: string) => void) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t("anyOption")}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <form onSubmit={apply} className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4" aria-label={t("filters")}>
      {field("report-project", t("project"), project, projects, setProject)}
      {field("report-type", t("type"), type, types, setType)}
      {field("report-assignee", t("assignee"), assignee, people, setAssignee)}
      <div className="grid gap-1.5">
        <Label htmlFor="report-from">{t("from")}</Label>
        <Input id="report-from" type="date" value={from} className="w-40" onChange={(event) => setFrom(event.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-to">{t("to")}</Label>
        <Input id="report-to" type="date" value={to} className="w-40" onChange={(event) => setTo(event.target.value)} />
      </div>
      <Button type="submit" size="sm">
        {t("applyFilters")}
      </Button>
    </form>
  );
}

export { ReportFilterBar };
