"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { ChecklistProgressChip } from "@/components/issues/checklist";
import { LabelChip } from "@/components/issues/label-color-picker";
import { toPriority } from "@/components/issues/pickers/types";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { IssueKey, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { rowToneClass } from "@/components/ui/row-tone";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rowToneForIssue } from "@/lib/issues/row-tone";
import { resolveLabelColor } from "@/lib/projects/constants";
import { cn } from "@/lib/utils";
import type { IssueRow } from "./issues-client";

export type IssueGroup = { label: string; issues: IssueRow[] };

type Props = {
  groups: IssueGroup[];
  groupBy: string;
  colSpan: number;
  /** `YYYY-MM-DD` for overdue/due-soon tones (D8), supplied by the client shell. */
  todayISO: string;
  show: (column: string) => boolean;
  selected: string[];
  sortedIds: string[];
  onToggleSelectAll: (checked: boolean) => void;
  onToggleSelect: (id: string, checked: boolean) => void;
  onOpen: (issue: IssueRow, opener?: HTMLElement | null) => void;
  workspaceSlug: string;
  /** Currently open issue key (`ENG-42`), highlighted on its row. */
  selectedKey: string | null;
};

/** The issues table: header row, group bands and one row per issue. */
export function IssuesTable({
  groups,
  groupBy,
  colSpan,
  todayISO,
  show,
  selected,
  sortedIds,
  onToggleSelectAll,
  onToggleSelect,
  onOpen,
  workspaceSlug,
  selectedKey,
}: Props) {
  const t = useTranslations("issuesPage");
  const ti = useTranslations("issues");
  const tt = useTranslations("sharedUi.rowTone");
  const toneOf = (issue: IssueRow) => rowToneForIssue(issue, todayISO);
  const toneLabel = (issue: IssueRow) => {
    const tone = toneOf(issue);
    if (tone === "overdue") return tt("overdue");
    if (tone === "due-soon") return tt("dueSoon");
    if (tone === "unassigned") return tt("unassigned");
    if (tone === "blocked") return tt("blocked");
    return null;
  };
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox
              aria-label={t("selectAll")}
              checked={sortedIds.length > 0 && selected.length === sortedIds.length}
              onCheckedChange={(value) => onToggleSelectAll(value === true)}
            />
          </TableHead>
          {show("Key") ? <TableHead>{t("columnKey")}</TableHead> : null}
          {show("Title") ? <TableHead>{t("columnSummary")}</TableHead> : null}
          {show("Type") ? <TableHead>{t("columnType")}</TableHead> : null}
          {show("Status") ? <TableHead>{t("columnStatus")}</TableHead> : null}
          {show("Priority") ? <TableHead>{t("columnPriority")}</TableHead> : null}
          {show("Assignee") ? <TableHead>{t("columnAssignee")}</TableHead> : null}
          {show("Sprint") ? <TableHead>{t("columnSprint")}</TableHead> : null}
          {show("Release") ? <TableHead>{t("columnRelease")}</TableHead> : null}
          {show("Component") ? <TableHead>{t("columnComponent")}</TableHead> : null}
          {show("Points") ? <TableHead>{t("columnPoints")}</TableHead> : null}
          {show("Labels") ? <TableHead>{t("columnLabels")}</TableHead> : null}
          {show("Checklist") ? <TableHead>{t("columnChecklist")}</TableHead> : null}
          {show("Updated") ? <TableHead>{t("columnUpdated")}</TableHead> : null}
        </TableRow>
      </TableHeader>
      {groups.map((group) => (
        <TableBody key={group.label}>
          {groupBy !== "None" ? (
            <TableRow className="bg-muted/60">
              <TableCell colSpan={colSpan} className="font-semibold capitalize text-foreground">
                {group.label}
              </TableCell>
            </TableRow>
          ) : null}
          {group.issues.map((issue) => (
            <TableRow
              key={issue.id}
              data-selected={selectedKey === issue.key || undefined}
              onClick={(event) => {
                // Modifier/middle clicks are left to the browser (they apply
                // to the title link); plain clicks anywhere else open the sheet.
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                onOpen(issue, event.currentTarget);
              }}
              data-tone={toneOf(issue)}
              className={cn("cursor-pointer", rowToneClass(toneOf(issue)), selectedKey === issue.key && "bg-primary-subtle")}
            >
              <TableCell onClick={(event) => event.stopPropagation()}>
                <Checkbox
                  aria-label={t("selectIssue", { key: issue.key })}
                  checked={selected.includes(issue.id)}
                  onCheckedChange={(value) => onToggleSelect(issue.id, value === true)}
                />
              </TableCell>
              {show("Key") ? (
                <TableCell>
                  <span className="text-left">
                    <IssueKey projectKey={issue.projectKey} number={issue.number} />
                  </span>
                </TableCell>
              ) : null}
              {show("Title") ? (
                <TableCell className="max-w-72">
                  <span className="flex max-w-full items-center gap-1.5">
                    <Link
                      href={`/w/${workspaceSlug}/issues/${issue.key}`}
                      aria-label={
                        toneLabel(issue)
                          ? ti("openIssueTone", { base: ti("openIssue", { key: issue.key, title: issue.title }), tone: toneLabel(issue) })
                          : ti("openIssue", { key: issue.key, title: issue.title })
                      }
                      className="min-w-0 truncate hover:text-primary"
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onOpen(issue, event.currentTarget);
                      }}
                    >
                      {issue.title}
                    </Link>
                    <BlockedBadge count={issue.blocked ? 1 : 0} />
                  </span>
                </TableCell>
              ) : null}
              {show("Type") ? (
                <TableCell>
                  <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                </TableCell>
              ) : null}
              {show("Status") ? (
                <TableCell>
                  <StatusLozenge category={issue.category} label={issue.statusName} />
                </TableCell>
              ) : null}
              {show("Priority") ? (
                <TableCell>
                  <PriorityIcon priority={toPriority(issue.priority)} />
                </TableCell>
              ) : null}
              {show("Assignee") ? (
                <TableCell>
                  {issue.assignee ? (
                    <span className="flex items-center gap-1.5">
                      <PersonLink id={issue.assignee.id} className="inline-flex min-w-0 items-center gap-2">
                        <UserAvatar id={issue.assignee.id} name={issue.assignee.name} src={issue.assignee.avatarUrl} className="size-5" />
                        <span className="truncate">{issue.assignee.name}</span>
                      </PersonLink>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ) : null}
              {show("Sprint") ? <TableCell className="text-xs text-muted-foreground">{issue.sprintName ?? "—"}</TableCell> : null}
              {show("Release") ? <TableCell className="text-xs text-muted-foreground">{issue.releaseName ?? "—"}</TableCell> : null}
              {show("Component") ? <TableCell className="text-xs text-muted-foreground">{issue.componentName ?? "—"}</TableCell> : null}
              {show("Points") ? <TableCell className="font-mono text-xs">{issue.points ?? "—"}</TableCell> : null}
              {show("Labels") ? (
                <TableCell>
                  <span className="flex gap-1" title={issue.labels.map((label) => label.name).join(", ")}>
                    {issue.labels.slice(0, 1).map((label) => (
                      <LabelChip key={label.id} label={label.name} color={resolveLabelColor(label.color)} />
                    ))}
                    {issue.labels.length > 1 ? <Lozenge>+{issue.labels.length - 1}</Lozenge> : null}
                  </span>
                </TableCell>
              ) : null}
              {show("Checklist") ? (
                <TableCell>
                  {issue.checklistTotal > 0 ? (
                    <ChecklistProgressChip done={issue.checklistDone} total={issue.checklistTotal} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ) : null}
              {show("Updated") ? <TableCell className="text-xs text-muted-foreground">{issue.updatedAt}</TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      ))}
    </Table>
  );
}
