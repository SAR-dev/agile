"use client";

import { CornerLeftUp, GitBranch, Link2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  createTicketAction,
  createTicketLinkAction,
  removeTicketLinkAction,
  searchLinkableTicketsAction,
  updateTicketAction,
} from "@/app/actions/tickets";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { CollapsibleSection } from "@/components/disclosure/collapsible-section";
import { type ChildTicket, ChildTickets } from "@/components/tickets/child-tickets";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { LinkTicketForm } from "@/components/tickets/link-ticket-form";
import { LinkedTickets, type LinkGroup, type TicketRelation } from "@/components/tickets/linked-tickets";
import { ParentPicker } from "@/components/tickets/pickers/entity-pickers";
import type { ParentOption } from "@/components/tickets/pickers/types";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import type { TicketDetail } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";

/**
 * Child and linked tickets as two folded sections. Each section carries its own
 * inline form (quick create, link search); the full create dialog stays one
 * "More options" click away.
 */
export function TicketRelationsSection({
  ws,
  workspaceId,
  ticket,
  parent,
  parents = [],
  canEdit = false,
}: {
  ws: string;
  workspaceId: string;
  ticket: TicketDetail;
  parent?: { title: string };
  parents?: ParentOption[];
  canEdit?: boolean;
}) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const router = useRouter();
  const refresh = useTicketRefresh();
  const key = formatTicketKey(ticket.projectKey, ticket.number);
  const [childDialogOpen, setChildDialogOpen] = React.useState(false);
  const [childTitle, setChildTitle] = React.useState("");
  const [parentBusy, setParentBusy] = React.useState(false);

  const changeParent = async (parentId: string) => {
    if (parentBusy || parentId === (ticket.parentId ?? "")) return;
    setParentBusy(true);
    try {
      const result = await updateTicketAction({ workspaceId, key, parentId: parentId || null });
      if (!result.ok) toast.error(result.error.message);
      else refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setParentBusy(false);
    }
  };

  const children: ChildTicket[] = ticket.children.map((child) => ({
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
  for (const link of ticket.linked) {
    const relation = link.type === "relates" ? "relates to" : link.type;
    const group = groups.find((item) => item.relation === relation) ?? { relation: relation as LinkGroup["relation"], tickets: [] };
    const linked = link.ticket;
    group.tickets.push({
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
  const linkedCount = groups.reduce((sum, group) => sum + group.tickets.length, 0);
  const done = children.filter((child) => child.category === "done").length;
  // Show by exception: open blockers stay visible in the folded header.
  const openBlockers = (groups.find((group) => group.relation === "is blocked by")?.tickets ?? []).filter(
    (blocker) => blocker.category !== "done",
  ).length;

  const createChild = async (title: string): Promise<boolean> => {
    try {
      const result = await createTicketAction({
        workspaceId,
        projectKey: ticket.projectKey,
        title,
        parentId: ticket.id,
        type: ticket.typeParentRule === "none" ? "task" : "subtask",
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
      {ticket.parentKey && parent ? (
        <div data-slot="parent-ticket" className="flex min-h-8 basis-full items-center gap-2 px-1 text-sm">
          <CornerLeftUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="shrink-0 font-medium">{t("parent")}</span>
          {canEdit ? (
            <ParentPicker
              className="min-w-0 flex-1"
              parents={parents}
              value={ticket.parentId ?? ""}
              onValueChange={(value) => void changeParent(value)}
            />
          ) : (
            <Link href={`/w/${ws}/tickets/${ticket.parentKey}`} className="flex min-w-0 items-center gap-2 hover:underline">
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{ticket.parentKey}</span>
              <span className="truncate">{parent.title}</span>
            </Link>
          )}
        </div>
      ) : null}
      <CollapsibleSection
        icon={GitBranch}
        title={t("childTickets")}
        count={children.length}
        hasValues={children.length > 0}
        meta={children.length > 0 ? t("doneOfTotal", { done, total: children.length }) : undefined}
        addLabel={t("addChildTicket")}
      >
        {(_open, adding, close) => (
          <>
            <ChildTickets
              tickets={children}
              onOpen={(child) => router.push(`/w/${ws}/tickets/${formatTicketKey(child.projectKey, child.number)}`)}
            />
            {adding ? (
              <div data-add-form>
                <InlineCreateRow
                  className="mt-1"
                  projectKey={ticket.projectKey}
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
        title={t("linkedTickets")}
        count={linkedCount}
        meta={openBlockers > 0 ? <span className="text-danger-strong">{t("blockedBy", { count: openBlockers })}</span> : undefined}
        hasValues={linkedCount > 0}
        addLabel={t("linkTicket")}
      >
        {(_open, adding, close) => (
          <>
            <LinkedTickets
              groups={groups}
              onOpen={(linked) => router.push(`/w/${ws}/tickets/${formatTicketKey(linked.projectKey, linked.number)}`)}
              onRemove={async (target, relation) => {
                try {
                  const result = await removeTicketLinkAction({ workspaceId, key, targetId: target.id, relation });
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
                <LinkTicketForm
                  workspaceId={workspaceId}
                  compact
                  onCancel={close}
                  onDone={close}
                  exclude={(candidate) => candidate.id === ticket.id}
                  searchTickets={async (term) => {
                    const result = await searchLinkableTicketsAction({ workspaceId, query: term });
                    if (!result.ok) throw new Error(result.error.message);
                    // Current project first; the sort is stable, so the server order holds within each group.
                    return [...result.data].sort(
                      (a, b) => Number(b.projectKey === ticket.projectKey) - Number(a.projectKey === ticket.projectKey),
                    );
                  }}
                  onLink={(target, relation: TicketRelation) =>
                    createTicketLinkAction({
                      workspaceId,
                      key,
                      targetKey: formatTicketKey(target.projectKey, target.number),
                      relation,
                    })
                      .then((result) => {
                        if (!result.ok) {
                          toast.error(result.error.message);
                          return false;
                        }
                        toast.success(t("ticketsLinked"));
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

      <CreateTicketDialog
        open={childDialogOpen}
        onOpenChange={setChildDialogOpen}
        workspaceId={workspaceId}
        projectKey={ticket.projectKey}
        defaultParentId={ticket.id}
        defaultType={ticket.typeParentRule === "none" ? "task" : "subtask"}
        defaultTitle={childTitle}
      />
    </>
  );
}
