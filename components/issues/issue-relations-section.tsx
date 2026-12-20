"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { createIssueLinkAction, removeIssueLinkAction, searchLinkableIssuesAction } from "@/app/actions/issues";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { LinkIssueDialog } from "@/components/issues/link-issue-dialog";
import { type IssueRelation, LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import type { IssueDetail } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";

export function IssueRelationsSection({
  ws,
  workspaceId,
  issue,
  childOpen,
  onChildOpenChange,
  linkOpen,
  onLinkOpenChange,
}: {
  ws: string;
  workspaceId: string;
  issue: IssueDetail;
  /** The dialogs are owned by the page so Add > Child issue / Link issue work while the sections are hidden. */
  childOpen: boolean;
  onChildOpenChange: (open: boolean) => void;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("issues");
  const terr = useTranslations("errors");
  const router = useRouter();
  const refresh = useIssueRefresh();
  const key = formatIssueKey(issue.projectKey, issue.number);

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
    });
    if (!groups.includes(group)) groups.push(group);
  }

  return (
    <>
      <ChildIssues
        issues={children}
        onAdd={() => onChildOpenChange(true)}
        onOpen={(child) => router.push(`/w/${ws}/issues/${formatIssueKey(child.projectKey, child.number)}`)}
      />
      <LinkedIssues
        groups={groups}
        onAdd={() => onLinkOpenChange(true)}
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
      <CreateIssueDialog
        open={childOpen}
        onOpenChange={onChildOpenChange}
        workspaceId={workspaceId}
        projectKey={issue.projectKey}
        defaultParentId={issue.id}
        defaultType={issue.typeParentRule === "none" ? "task" : "subtask"}
      />
      <LinkIssueDialog
        open={linkOpen}
        onOpenChange={onLinkOpenChange}
        searchIssues={async (term) => {
          const result = await searchLinkableIssuesAction({ workspaceId, query: term });
          if (!result.ok) throw new Error(result.error.message);
          return result.data;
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
    </>
  );
}
