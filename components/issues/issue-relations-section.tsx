"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createIssueLinkAction, removeIssueLinkAction, searchLinkableIssuesAction } from "@/app/actions/issues";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { LinkIssueDialog } from "@/components/issues/link-issue-dialog";
import { type IssueRelation, LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import { toIssueType, toStatus } from "@/components/issues/pickers/types";
import type { IssueDetail } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";

export function IssueRelationsSection({ ws, workspaceId, issue }: { ws: string; workspaceId: string; issue: IssueDetail }) {
  const t = useTranslations("issues");
  const router = useRouter();
  const refresh = useIssueRefresh();
  const [childOpen, setChildOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const key = formatIssueKey(issue.projectKey, issue.number);

  const children: ChildIssue[] = issue.children.map((child) => ({
    id: child.id,
    projectKey: child.projectKey,
    number: child.number,
    title: child.title,
    status: child.status,
    statusName: child.statusName,
    category: child.category,
    type: toIssueType(child.type),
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
        onAdd={() => setChildOpen(true)}
        onOpen={(child) => router.push(`/w/${ws}/issues/${formatIssueKey(child.projectKey, child.number)}`)}
      />
      <LinkedIssues
        groups={groups}
        onAdd={() => setLinkOpen(true)}
        onOpen={(linked) => router.push(`/w/${ws}/issues/${formatIssueKey(linked.projectKey, linked.number)}`)}
        onRemove={(target, relation) =>
          void removeIssueLinkAction({ workspaceId, key, targetId: target.id, relation }).then((result) => {
            if (!result.ok) return toast.error(result.error.message);
            toast.success(t("linkRemoved"));
            refresh();
          })
        }
      />
      <CreateIssueDialog
        open={childOpen}
        onOpenChange={setChildOpen}
        workspaceId={workspaceId}
        projectKey={issue.projectKey}
        defaultParentId={issue.id}
        defaultType={issue.type === "epic" ? "task" : "subtask"}
      />
      <LinkIssueDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        searchIssues={(term) => searchLinkableIssuesAction({ workspaceId, query: term }).then((result) => (result.ok ? result.data : []))}
        onLink={(target, relation: IssueRelation) =>
          createIssueLinkAction({
            workspaceId,
            key,
            targetKey: formatIssueKey(target.projectKey, target.number),
            relation,
          }).then((result) => {
            if (!result.ok) {
              toast.error(result.error.message);
              return false;
            }
            toast.success(t("issuesLinked"));
            refresh();
            return true;
          })
        }
      />
    </>
  );
}
