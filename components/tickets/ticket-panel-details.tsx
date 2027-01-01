"use client";

import { CheckSquare, CornerLeftUp, Link2, Paperclip } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import { PersonLink } from "@/components/people/person-link";
import { LabelChip } from "@/components/tickets/label-color-picker";
import { UserAvatar } from "@/components/ui/avatar";
import { StatusLozenge } from "@/components/ui/lozenge";
import { PriorityIcon } from "@/components/ui/ticket-meta";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDate } from "@/lib/format/date";
import type { LabelColor } from "@/lib/projects/constants";
import type { ProjectFieldView } from "@/lib/projects/fields";
import type { TicketDetail } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";

type TicketPanelDetailsProps = {
  ws: string;
  ticket: TicketDetail;
  fields?: ProjectFieldView[];
  attachments?: AttachmentView[];
  mentionedIn?: { pageId: string; spaceKey: string; title: string }[];
};

const ROW = "grid grid-cols-[84px_minmax(0,1fr)] gap-2 py-0.5";
const LABEL = "flex min-h-8 items-center text-xs text-muted-foreground";
const VALUE = "flex min-h-8 min-w-0 items-center gap-1.5 px-1.5 text-sm";

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div data-slot="field-row" className={ROW}>
      <span className={LABEL}>{label}</span>
      <div className={VALUE}>{children}</div>
    </div>
  );
}

/** Read-only details for the docked ticket panel; comments stay interactive below. */
export function TicketPanelDetails({ ws, ticket, fields = [], attachments = [], mentionedIn = [] }: TicketPanelDetailsProps) {
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const ts = useTranslations("sharedUi.checklist");
  const key = formatTicketKey(ticket.projectKey, ticket.number);
  const fullPageHref = `/w/${ws}/tickets/${key}`;
  const customValues = fields
    .filter((field) => !field.archived && ticket.customFields[field.key] !== undefined && ticket.customFields[field.key] !== null)
    .map((field) => ({ label: field.label, value: String(ticket.customFields[field.key]) }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t("details")}</h2>
        <Link href={fullPageHref} className="text-xs text-primary-strong hover:underline">
          {t("editOnFullPage")}
        </Link>
      </div>
      <div className="flex flex-col gap-0.5">
        <DetailRow label={t("status")}>
          <StatusLozenge category={ticket.category} label={ticket.statusName} />
        </DetailRow>
        <DetailRow label={t("assignee")}>
          {ticket.assignee ? (
            <PersonLink id={ticket.assignee.id} className="flex min-w-0 items-center gap-2">
              <UserAvatar id={ticket.assignee.id} name={ticket.assignee.name} src={ticket.assignee.avatarUrl} className="size-5" />
              <span className="truncate">{ticket.assignee.name}</span>
            </PersonLink>
          ) : (
            <span className="text-muted-foreground">{t("unassigned")}</span>
          )}
        </DetailRow>
        <DetailRow label={t("priority")}>
          <PriorityIcon priority={ticket.priority} />
          <span className="truncate">{te(`priority.${ticket.priority}`)}</span>
        </DetailRow>
      </div>
      <div className="flex flex-col gap-0.5 border-t border-border pt-2">
        <DetailRow label={t("type")}>
          <span className="truncate">{ticket.typeName}</span>
        </DetailRow>
        {ticket.sprintName ? (
          <DetailRow label={t("sprint")}>
            <span className="truncate">{ticket.sprintName}</span>
          </DetailRow>
        ) : null}
        {ticket.releaseName ? (
          <DetailRow label={t("release")}>
            <span className="truncate">{ticket.releaseName}</span>
          </DetailRow>
        ) : null}
        {ticket.componentName ? (
          <DetailRow label={t("component")}>
            <span className="truncate">{ticket.componentName}</span>
          </DetailRow>
        ) : null}
        {ticket.points !== null ? (
          <DetailRow label={t("estimate")}>
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-xs">
              {ticket.points}
            </span>
          </DetailRow>
        ) : null}
        {ticket.startDate ? (
          <DetailRow label={t("startDate")}>
            <span>{formatDate(ticket.startDate)}</span>
          </DetailRow>
        ) : null}
        {ticket.dueDate ? (
          <DetailRow label={t("dueDate")}>
            <span>{formatDate(ticket.dueDate)}</span>
          </DetailRow>
        ) : null}
        {ticket.labels.length > 0 ? (
          <DetailRow label={t("labelsField")}>
            <span className="flex flex-wrap gap-1">
              {ticket.labels.map((label) => (
                <LabelChip key={label.id} label={label.name} color={label.color as LabelColor} />
              ))}
            </span>
          </DetailRow>
        ) : null}
        {customValues.map((entry) => (
          <DetailRow key={entry.label} label={entry.label}>
            <span className="truncate">{entry.value}</span>
          </DetailRow>
        ))}
        <DetailRow label={t("reporter")}>
          <PersonLink id={ticket.reporter.id} className="flex min-w-0 items-center gap-2">
            <UserAvatar id={ticket.reporter.id} name={ticket.reporter.name} src={ticket.reporter.avatarUrl} className="size-5" />
            <span className="truncate">{ticket.reporter.name}</span>
          </PersonLink>
        </DetailRow>
        <DetailRow label={t("created")}>
          <span>{formatDate(ticket.createdAt)}</span>
        </DetailRow>
      </div>
      <CollapsibleSectionGroup compact>
        <CollapsibleSection
          icon={CheckSquare}
          title={ts("title")}
          count={ticket.checklist.length}
          meta={
            ticket.checklist.length > 0 ? `${ticket.checklist.filter((item) => item.done).length}/${ticket.checklist.length}` : undefined
          }
          hasValues={ticket.checklist.length > 0}
          canEdit={false}
        >
          <ul className="flex flex-col gap-1 text-sm">
            {ticket.checklist.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <span aria-hidden="true">{item.done ? "☑" : "☐"}</span>
                <span className={item.done ? "text-muted-foreground line-through" : undefined}>{item.label}</span>
              </li>
            ))}
          </ul>
        </CollapsibleSection>
        <CollapsibleSection
          icon={CornerLeftUp}
          title={t("childTickets")}
          count={ticket.children.length + (ticket.parentKey ? 1 : 0)}
          hasValues={Boolean(ticket.parentKey) || ticket.children.length > 0}
          canEdit={false}
        >
          <div className="flex flex-col gap-1.5 text-sm">
            {ticket.parentKey ? (
              <p>
                <span className="text-muted-foreground">{t("parent")}: </span>
                <Link href={`/w/${ws}/tickets/${ticket.parentKey}`} className="font-mono text-xs hover:underline">
                  {ticket.parentKey}
                </Link>
              </p>
            ) : null}
            {ticket.children.map((child) => (
              <p key={child.id}>
                <span className="font-mono text-xs text-muted-foreground">{formatTicketKey(child.projectKey, child.number)}</span>{" "}
                <Link href={`/w/${ws}/tickets/${formatTicketKey(child.projectKey, child.number)}`} className="hover:underline">
                  {child.title}
                </Link>
              </p>
            ))}
          </div>
        </CollapsibleSection>
        <CollapsibleSection
          icon={Link2}
          title={t("linkedTickets")}
          count={ticket.linked.length}
          hasValues={ticket.linked.length > 0}
          canEdit={false}
        >
          <div className="flex flex-col gap-1.5 text-sm">
            {ticket.linked.map((link) => (
              <p key={`${link.ticket.id}-${link.type}`}>
                <span className="text-muted-foreground">{link.type}: </span>
                <Link
                  href={`/w/${ws}/tickets/${formatTicketKey(link.ticket.projectKey, link.ticket.number)}`}
                  className="font-mono text-xs hover:underline"
                >
                  {formatTicketKey(link.ticket.projectKey, link.ticket.number)}
                </Link>{" "}
                {link.ticket.title}
              </p>
            ))}
          </div>
        </CollapsibleSection>
        <CollapsibleSection
          icon={Paperclip}
          title={t("attachments")}
          count={attachments.length}
          hasValues={attachments.length > 0}
          canEdit={false}
        >
          <ul className="flex flex-col gap-1 text-sm">
            {attachments.map((file) => (
              <li key={file.id} className="truncate">
                {file.name}
              </li>
            ))}
          </ul>
        </CollapsibleSection>
        <CollapsibleSection
          icon={Link2}
          title={t("mentionedIn")}
          count={mentionedIn.length}
          hasValues={mentionedIn.length > 0}
          canEdit={false}
        >
          <ul className="flex flex-col gap-1 text-sm">
            {mentionedIn.map((page) => (
              <li key={page.pageId}>
                <Link href={`/w/${ws}/wiki/${page.spaceKey}/${page.pageId}`} className="hover:underline">
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      </CollapsibleSectionGroup>
    </div>
  );
}
