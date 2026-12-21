"use client";

import { GitBranch, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createIssueAction, createIssueLinkAction, removeIssueLinkAction, searchLinkableIssuesAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { CollapsibleSection } from "@/components/disclosure/collapsible-section";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { LinkIssueForm } from "@/components/issues/link-issue-form";
import { type IssueRelation, LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import type { IssueDetail } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";

/**
 * Child and linked issues as two folded sections. Each section carries its own
 * inline form (quick create, link search); the full create dialog stays one
 * "More options" click away.
 */
export function IssueRelationsSection({ ws, workspaceId, issue }: { ws: string; workspaceId: string; issue: IssueDetail }) {
  const t = useTranslations("issues");
  const terr = useTranslations("errors");
  const router = useRouter();
  const refresh = useIssueRefresh();
  const key = formatIssueKey(issue.projectKey, issue.number);
  const [childDialogOpen, setChildDialogOpen] = React.useState(false);
  const [childTitle, setChildTitle] = React.useState("");

  const children: ChildIssue[] = issue.children.map((child) => ({
    id: child.id,
    projectKey: child.projectKey,
    number: child.number,
    title: child.title,
    status: child.status,
    statusName: child.statusName,
    category: child.category,
    type: child.type,
    typeName: child.typeName,
    typeColor: child.typeColor,
    points: child.points ?? undefined,
    assignee: child.assignee ?? undefined,
  }));
  const groups: LinkGroup[] = [];
  for (const link of issue.linked) {
    const relation = link.type === "relates" ? "relates to" : link.type;
    const group = groups.find((item) => item.relation === relation) ?? { relation: relation as LinkGroup["relation"], issues: [] };
    const linked = link.issue;
    group.issues.push({
      id: linked.id,
      projectKey: linked.projectKey,
      number: linked.number,
      title: linked.title,
      status: linked.status,
      statusName: linked.statusName,
      category: linked.category,
      type: linked.type,
      typeName: linked.typeName,
      typeColor: linked.typeColor,
    });
    if (!groups.includes(group)) groups.push(group);
  }
  const linkedCount = groups.reduce((sum, group) => sum + group.issues.length, 0);
  const done = children.filter((child) => child.category === "done").length;
  // Show by exception: open blockers stay visible in the folded header.
  const openBlockers = (groups.find((group) => group.relation === "is blocked by")?.issues ?? []).filter(
    (blocker) => blocker.category !== "done",
  ).length;

  const createChild = async (title: string): Promise<boolean> => {
    try {
      const result = await createIssueAction({
        workspaceId,
        projectKey: issue.projectKey,
        title,
        parentId: issue.id,
        type: issue.typeParentRule === "none" ? "task" : "subtask",
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      refresh();
      return true;
    } catch {
      // A network failure must say so and keep the typed title.
      toast.error(terr("unexpected"));
      return false;
    }
  };

  return (
    <>
      <CollapsibleSection
        icon={GitBranch}
        title={t("childIssues")}
        count={children.length}
        hasValues={children.length > 0}
        meta={children.length > 0 ? t("doneOfTotal", { done, total: children.length }) : undefined}
        addLabel={t("addChildIssue")}
      >
        {(_open, adding, close) => (
          <>
            <ChildIssues
              issues={children}
              onOpen={(child) => router.push(`/w/${ws}/issues/${formatIssueKey(child.projectKey, child.number)}`)}
            />
            {adding ? (
              <div data-add-form>
                <InlineCreateRow
                  className="mt-1"
                  projectKey={issue.projectKey}
                  onCreate={createChild}
                  onCancel={close}
                  onMoreOptions={(title) => {
                    setChildTitle(title);
                    setChildDialogOpen(true);
                  }}
                />
              </div>
            ) : null}
          </>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        icon={Link2}
        title={t("linkedIssues")}
        count={linkedCount}
        meta={openBlockers > 0 ? <span className="text-danger-strong">{t("blockedBy", { count: openBlockers })}</span> : undefined}
        hasValues={linkedCount > 0}
        addLabel={t("linkIssue")}
      >
        {(_open, adding, close) => (
          <>
            <LinkedIssues
              groups={groups}
              onOpen={(linked) => router.push(`/w/${ws}/issues/${formatIssueKey(linked.projectKey, linked.number)}`)}
              onRemove={async (target, relation) => {
                try {
                  const result = await removeIssueLinkAction({ workspaceId, key, targetId: target.id, relation });
                  if (!result.ok) {
                    toast.error(result.error.message);
                    return;
                  }
                  toast.success(t("linkRemoved"));
                  refresh();
                } catch {
                  toast.error(terr("unexpected"));
                }
              }}
            />
            {adding ? (
              <div data-add-form className="mt-1">
                <LinkIssueForm
                  workspaceId={workspaceId}
                  compact
                  onCancel={close}
                  onDone={close}
                  exclude={(candidate) => candidate.id === issue.id}
                  searchIssues={async (term) => {
                    const result = await searchLinkableIssuesAction({ workspaceId, query: term });
                    if (!result.ok) throw new Error(result.error.message);
                    // Current project first; the sort is stable, so the server order holds within each group.
                    return [...result.data].sort(
                      (a, b) => Number(b.projectKey === issue.projectKey) - Number(a.projectKey === issue.projectKey),
                    );
                  }}
                  onLink={(target, relation: IssueRelation) =>
                    createIssueLinkAction({
                      workspaceId,
                      key,
                      targetKey: formatIssueKey(target.projectKey, target.number),
                      relation,
                    })
                      .then((result) => {
                        if (!result.ok) {
                          toast.error(result.error.message);
                          return false;
                        }
                        toast.success(t("issuesLinked"));
                        refresh();
                        return true;
                      })
                      .catch(() => {
                        toast.error(terr("unexpected"));
                        return false;
                      })
                  }
                />
              </div>
            ) : null}
          </>
        )}
      </CollapsibleSection>

      <CreateIssueDialog
        open={childDialogOpen}
        onOpenChange={setChildDialogOpen}
        workspaceId={workspaceId}
        projectKey={issue.projectKey}
        defaultParentId={issue.id}
        defaultType={issue.typeParentRule === "none" ? "task" : "subtask"}
        defaultTitle={childTitle}
      />
    </>
  );
}
