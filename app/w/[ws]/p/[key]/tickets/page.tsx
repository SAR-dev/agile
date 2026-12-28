import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { RestoreTicketButton } from "@/components/tickets/restore-ticket-button";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusLozenge } from "@/components/ui/lozenge";
import { TicketKey } from "@/components/ui/ticket-meta";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { firstParam, firstValues, searchParamsToRecord } from "@/lib/search-params";
import { listForProject } from "@/lib/sprints/queries";
import { buildPageFilters, findParentKey, toTicketListRow } from "@/lib/tickets/page-filters";
import { countTickets, listDeletedTickets, listTickets, listTicketsPage } from "@/lib/tickets/read-model";
import { listSavedFilters } from "@/lib/tickets/saved-filters";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { TicketsContent } from "./tickets-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export const instant = false;

export default async function TicketsPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());

  // Trash (A12a): archived tickets with restore actions, instead of the table.
  if (firstParam(query.deleted) === "1") {
    const [ti, nav, locale] = await Promise.all([getTranslations("tickets"), getTranslations("nav"), getLocale()]);
    const deleted = await listDeletedTickets(ctx, workspace.id, project.key);
    return (
      <>
        <ShellBreadcrumb items={[workspace.name, project.key, nav("tickets"), ti("trash")]} />
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
          <PageHeader
            title={ti("trash")}
            meta={deleted.length}
            actions={
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${ws}/p/${project.key}/tickets`}>{nav("tickets")}</Link>
              </Button>
            }
          />
          {deleted.length === 0 ? (
            <EmptyState title={ti("trashEmpty")} />
          ) : (
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {deleted.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 text-sm"
                >
                  <TicketKey projectKey={ticket.projectKey} number={ticket.number} className="mr-auto sm:mr-0" />
                  <span className="order-last line-clamp-2 basis-full break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate">
                    {ticket.title}
                  </span>
                  <StatusLozenge category={ticket.category} label={ticket.statusName} />
                  <span className="hidden text-xs text-muted-foreground sm:inline">{formatDate(ticket.updatedAt, locale)}</span>
                  <RestoreTicketButton workspaceId={workspace.id} ticketKey={ticket.key} />
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );
  }

  // Structured filters arrive as URL params (chips toggle them); execution is
  // server-side through the shared filter model in read-model.
  const filterParams = searchParamsToRecord(query);
  const { filters } = await buildPageFilters(ctx, workspace.id, project.key, filterParams, { jql: true });

  const [
    ticketPage,
    members,
    labels,
    releases,
    components,
    sprintRows,
    savedFilters,
    workspaceStatuses,
    totalTickets,
    projectFields,
    triageCount,
    types,
    parentKey,
  ] = await Promise.all([
    listTicketsPage(ctx, workspace.id, project.key, { ...filters, limit: 50 }),
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    listReleases(ctx, workspace.id, project.key),
    listComponents(ctx, workspace.id, project.key),
    listForProject(ctx, workspace.id, project.key),
    listSavedFilters(ctx, workspace.id, project.id),
    listStatuses(ctx, workspace.id, { includeArchived: true }),
    countTickets(ctx, workspace.id, project.key, filters),
    listFields(ctx, workspace.id, project.key).catch(() => []),
    project.triageEnabled ? countTickets(ctx, workspace.id, project.key, { inTriage: true, triageSnoozed: "visible" }) : Promise.resolve(0),
    listTypes(ctx, workspace.id, { includeArchived: true }),
    filterParams.parent ? findParentKey(ctx, workspace.id, project.key, filterParams.parent) : null,
  ]);
  const [t, nav, locale, ti] = await Promise.all([
    getTranslations("ticketsPage"),
    getTranslations("nav"),
    getLocale(),
    getTranslations("tickets"),
  ]);
  const tickets = ticketPage.items;
  // Parent candidates for the create dialog must not shrink with the active filters.
  const parentSource = Object.keys(filterParams).length === 0 ? tickets : await listTickets(ctx, workspace.id, project.key, { limit: 200 });
  const parentOptions = parentSource
    .filter((ticket) => ticket.typeParentRule === "none")
    .map((ticket) => ({ id: ticket.id, projectKey: ticket.projectKey, number: ticket.number, title: ticket.title }));

  const rows = tickets.map((ticket) => toTicketListRow(ticket, locale));
  const people = members.map((member) => ({ id: member.id, name: member.name, deactivated: member.deactivatedAt !== null }));
  const sprintOptions = sprintRows.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    state: sprint.state,
  }));
  const selectedParam = firstParam(query.selected);
  const parsed = selectedParam ? parseTicketKey(selectedParam) : null;
  // Format-only validation: the sheet fetches and authorizes the ticket itself.
  const initialSelectedKey = parsed ? formatTicketKey(parsed.projectKey, parsed.number) : null;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("tickets")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={nav("tickets")}
          meta={t("meta", { count: rows.length, key: project.key })}
          actions={
            <>
              {project.triageEnabled ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/w/${ws}/p/${project.key}/triage`}>{ti("triageLink", { count: triageCount })}</Link>
                </Button>
              ) : null}
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${ws}/p/${project.key}/tickets?deleted=1`}>{ti("trash")}</Link>
              </Button>
            </>
          }
        />
        <TicketsContent
          workspaceId={workspace.id}
          projectId={project.id}
          projectKey={project.key}
          // The list's filters are single-choice: a multi-value board view applies its first value.
          initialSavedFilters={savedFilters.map((saved) => ({ ...saved, params: firstValues(saved.params) }))}
          statuses={workspaceStatuses.filter((status) => !status.archived)}
          filterSources={{
            statuses: workspaceStatuses.map(({ key, name, archived }) => ({ id: key, name, archived })),
            types: types.map(({ key, name, archived }) => ({ id: key, name, archived })),
            releases: releases.map(({ id, name, state }) => ({ id, name, archived: state === "archived" })),
            parentKey,
          }}
          rows={rows}
          totalTickets={totalTickets}
          initialNextCursor={ticketPage.nextCursor}
          initialSort={filters.sort ?? "updated"}
          workspaceSlug={ws}
          initialSelectedKey={initialSelectedKey}
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name, color }) => ({ id, name, color }))}
          releases={releases.filter((release) => release.state !== "archived").map(({ id, name }) => ({ id, name }))}
          components={components.map(({ id, name }) => ({ id, name }))}
          fields={projectFields.map((field) => ({ id: field.id, label: field.label, kind: field.kind, options: field.options }))}
          filterParams={filterParams}
          queryText={filterParams.q ?? ""}
          parentOptions={parentOptions}
        />
      </div>
    </>
  );
}
