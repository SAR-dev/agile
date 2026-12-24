import { notFound, redirect } from "next/navigation";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { TicketView } from "@/components/tickets/ticket-view";
import { getCtx } from "@/lib/permissions/ctx";
import { getTicketViewData } from "@/lib/tickets/view-data";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; "KEY-N": string }>;
  searchParams: Promise<{ comment?: string | string[] }>;
};

export const instant = false;

/**
 * The full ticket page. It renders exactly what the side sheet renders: both call
 * `getTicketViewData` and hand the result to the same `TicketView`, so the two
 * containers cannot drift apart.
 */
export default async function TicketPage({ params, searchParams }: Props) {
  const { ws, "KEY-N": keyParam } = await params;
  const { comment } = await searchParams;
  const commentId =
    typeof comment === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(comment) ? comment : undefined;
  const parsed = parseTicketKey(keyParam);
  if (!parsed) notFound();
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const key = formatTicketKey(parsed.projectKey, parsed.number);
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const data = await getTicketViewData(ctx, workspace.id, key, { commentId }).catch(() => notFound());

  return (
    <>
      <ShellBreadcrumb items={data.breadcrumb} />
      {/* No padding here, so the column borders meet the shell's. 2.75rem is the top bar. */}
      <div className="flex flex-col lg:min-h-[calc(100dvh-2.75rem-var(--banner-height))]">
        <TicketView
          fullPage
          ws={data.ws}
          workspaceId={data.workspaceId}
          aiEnabled={data.aiEnabled}
          canEditChecklist={data.canEditChecklist}
          canOverrideBlocked={data.canOverrideBlocked}
          ticket={data.ticket}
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
