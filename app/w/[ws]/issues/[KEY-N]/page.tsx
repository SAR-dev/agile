import { notFound, redirect } from "next/navigation";
import { IssueView } from "@/components/issues/issue-view";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getIssueViewData } from "@/lib/issues/view-data";
import { getCtx } from "@/lib/permissions/ctx";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; "KEY-N": string }> };

export const instant = false;

/**
 * The full issue page. It renders exactly what the side sheet renders: both call
 * `getIssueViewData` and hand the result to the same `IssueView`, so the two
 * containers cannot drift apart.
 */
export default async function IssuePage({ params }: Props) {
  const { ws, "KEY-N": keyParam } = await params;
  const parsed = parseIssueKey(keyParam);
  if (!parsed) notFound();
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const key = formatIssueKey(parsed.projectKey, parsed.number);
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const data = await getIssueViewData(ctx, workspace.id, key).catch(() => notFound());

  return (
    <>
      <ShellBreadcrumb items={data.breadcrumb} />
      <div className="p-5">
        <IssueView
          ws={data.ws}
          workspaceId={data.workspaceId}
          aiEnabled={data.aiEnabled}
          canEditChecklist={data.canEditChecklist}
          issue={data.issue}
          descriptionContent={data.descriptionContent}
          attachments={data.attachments}
          people={data.people}
          sprints={data.sprints}
          labels={data.labels}
          parents={data.parents}
          mentionedIn={data.mentionedIn}
          worklogs={data.worklogs}
          customActions={data.customActions}
          reactionEmojis={data.reactionEmojis}
          devLinks={data.devLinks}
          statuses={data.statuses}
          types={data.types}
          fields={data.fields}
          releases={data.releases}
          components={data.components}
          discussion={data.discussion}
        />
      </div>
    </>
  );
}
