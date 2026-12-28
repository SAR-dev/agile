"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ActiveFilterChips, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "__all__";

type Option = { value: string; label: string };
type Values = { project: string; type: string; assignee: string; from: string; to: string };

/** Shared report filters (project unless scoped, type, assignee, date range) behind one sheet, kept as URL params so views are shareable. */
function ReportFilterBar({
  workspaceSlug,
  projectKey,
  projects,
  types,
  people,
  initial,
  view,
  onApply,
}: {
  workspaceSlug: string;
  /** Set on a project's Reports page: no project selector, and filters stay on that page. */
  projectKey?: string;
  projects: Option[];
  types: Option[];
  people: Option[];
  initial: Values;
  /** Current report view, kept in the URL when filters are applied. */
  view?: string;
  /** Showcase-only: intercept the apply instead of navigating. */
  onApply?: (next: Values) => void;
}) {
  const router = useRouter();
  const t = useTranslations("reports");
  const tf = useTranslations("filters");
  const optionName = (entries: Option[], value: string) => entries.find((entry) => entry.value === value)?.label ?? value;

  const active = [
    ...(!projectKey && initial.project
      ? [{ key: "project", label: tf("chipProject", { name: optionName(projects, initial.project) }) }]
      : []),
    ...(initial.type ? [{ key: "type", label: tf("chipType", { name: optionName(types, initial.type) }) }] : []),
    ...(initial.assignee ? [{ key: "assignee", label: tf("chipAssignee", { name: optionName(people, initial.assignee) }) }] : []),
    ...(initial.from ? [{ key: "from", label: tf("chipFrom", { date: initial.from }) }] : []),
    ...(initial.to ? [{ key: "to", label: tf("chipTo", { date: initial.to }) }] : []),
  ];

  const push = (next: Values) => {
    if (onApply) {
      onApply(next);
      return;
    }
    const params = new URLSearchParams();
    // Keep the selected report: applying filters should not bounce back to the default view.
    if (view) params.set("view", view);
    if (!projectKey && next.project) params.set("project", next.project);
    if (next.type) params.set("type", next.type);
    if (next.assignee) params.set("assignee", next.assignee);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    const path = projectKey ? `/w/${workspaceSlug}/p/${projectKey}/reports` : `/w/${workspaceSlug}/reports`;
    router.push(`${path}${params.size ? `?${params}` : ""}`);
  };
  const remove = (key: string) => push({ ...initial, [key]: "" });

  return (
    <div className="flex flex-col gap-2" data-slot="report-filter-bar">
      <FilterSheet
        active={active}
        initial={initial}
        onApply={(draft: FilterValues) =>
          push({
            project: draft.project ?? "",
            type: draft.type ?? "",
            assignee: draft.assignee ?? "",
            from: draft.from ?? "",
            to: draft.to ?? "",
          })
        }
      >
        {(draft, set) => (
          <>
            {projectKey ? null : (
              <FilterField id="report-project" label={t("project")}>
                <Select value={draft.project || ALL} onValueChange={(value) => set("project", value === ALL ? "" : value)}>
                  <SelectTrigger id="report-project" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("anyOption")}</SelectItem>
                    {projects.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
            )}
            <FilterField id="report-type" label={t("type")}>
              <Select value={draft.type || ALL} onValueChange={(value) => set("type", value === ALL ? "" : value)}>
                <SelectTrigger id="report-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("anyOption")}</SelectItem>
                  {types.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
            <FilterField id="report-assignee" label={t("assignee")}>
              <Select value={draft.assignee || ALL} onValueChange={(value) => set("assignee", value === ALL ? "" : value)}>
                <SelectTrigger id="report-assignee" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("anyOption")}</SelectItem>
                  {people.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
            <FilterField id="report-from" label={t("from")}>
              <Input id="report-from" type="date" value={draft.from ?? ""} onChange={(event) => set("from", event.target.value)} />
            </FilterField>
            <FilterField id="report-to" label={t("to")}>
              <Input id="report-to" type="date" value={draft.to ?? ""} onChange={(event) => set("to", event.target.value)} />
            </FilterField>
          </>
        )}
      </FilterSheet>
      <ActiveFilterChips
        active={active}
        onRemove={remove}
        onClear={() => push({ project: "", type: "", assignee: "", from: "", to: "" })}
      />
    </div>
  );
}

export { ReportFilterBar };
