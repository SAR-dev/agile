/**
 * Jira Cloud REST v3 reader.
 *
 * Uses `search/jql` (the old `/search` endpoint returns 410), converts ADF
 * bodies with the shared converters, downloads attachment binaries and keeps
 * authors and timestamps for comments. Sprints come from the Agile API.
 */
import { z } from "zod";
import { adfToHtml } from "@/lib/import/convert/adf";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import type { JiraReadResult, JiraSourceLink, JiraSourceSprint, JiraSourceTicket } from "@/lib/import/jira-model";
import type { AtlassianClient } from "./atlassian";

const User = z.object({ accountId: z.string().optional(), displayName: z.string().default("Unknown"), emailAddress: z.string().nullish() });
const Adf = z.record(z.string(), z.unknown());
const Fields = z
  .object({
    summary: z.string().default("(no summary)"),
    description: Adf.nullish(),
    tickettype: z.object({ name: z.string().default("Task") }),
    status: z.object({ name: z.string().default("To Do"), statusCategory: z.object({ key: z.string() }).optional() }).optional(),
    priority: z.object({ name: z.string().default("Medium") }).optional(),
    assignee: User.nullish(),
    reporter: User.nullish(),
    labels: z.array(z.string()).default([]),
    parent: z.object({ key: z.string() }).nullish(),
    ticketlinks: z
      .array(
        z.object({
          type: z.object({ name: z.string(), inward: z.string().optional(), outward: z.string().optional() }),
          inwardTicket: z.object({ key: z.string() }).optional(),
          outwardTicket: z.object({ key: z.string() }).optional(),
        }),
      )
      .default([]),
    attachment: z
      .array(
        z.object({
          id: z.string(),
          filename: z.string(),
          mimeType: z.string().optional(),
          size: z.number().optional(),
          content: z.string(),
        }),
      )
      .default([]),
    comment: z
      .object({
        comments: z.array(
          z.object({
            id: z.string(),
            author: User.nullish(),
            body: Adf.nullish(),
            created: z.string().nullish(),
            updated: z.string().nullish(),
          }),
        ),
      })
      .optional(),
    created: z.string().nullish(),
    updated: z.string().nullish(),
  })
  .loose();
const Ticket = z.object({ id: z.string(), key: z.string(), fields: Fields });
const Search = z.object({
  tickets: z.array(Ticket).default([]),
  nextPageToken: z.string().optional(),
  isLast: z.boolean().optional(),
});
const Project = z.object({ id: z.string(), key: z.string(), name: z.string() });

export type JiraRestOptions = {
  /** Comma-separated custom field id holding story points (e.g. customfield_10016). */
  storyPointsField?: string;
  includeAttachments?: boolean;
  includeLinks?: boolean;
  includeSprints?: boolean;
  pageSize?: number;
};

export async function readJiraRest(client: AtlassianClient, projectKey: string, options: JiraRestOptions = {}): Promise<JiraReadResult> {
  const warnings: JiraReadResult["warnings"] = [];
  const project = Project.parse(await client.getJson(`/rest/api/3/project/${encodeURIComponent(projectKey)}`));
  const fields = [
    "summary",
    "description",
    "tickettype",
    "status",
    "priority",
    "assignee",
    "reporter",
    "labels",
    "parent",
    "ticketlinks",
    "attachment",
    "comment",
    "created",
    "updated",
    ...(options.storyPointsField ? [options.storyPointsField] : []),
  ].join(",");

  const raw: z.infer<typeof Ticket>[] = [];
  let startAt = 0;
  let nextPageToken: string | undefined;
  for (;;) {
    const search = Search.parse(
      await client.getJson("/rest/api/3/search/jql", {
        jql: `project = "${projectKey}" ORDER BY created ASC`,
        fields,
        maxResults: options.pageSize ?? 100,
        ...(nextPageToken ? { nextPageToken } : { startAt }),
      }),
    );
    raw.push(...search.tickets);
    if (search.nextPageToken) {
      nextPageToken = search.nextPageToken;
      continue;
    }
    if (search.isLast || search.tickets.length === 0) break;
    startAt += search.tickets.length;
  }

  const tickets: JiraSourceTicket[] = [];
  for (const ticket of raw) {
    const f = ticket.fields;
    const number = Number(ticket.key.split("-").at(-1));
    const description = f.description ? convert(adfToHtml(f.description)) : null;

    const comments = [];
    for (const comment of f.comment?.comments ?? []) {
      const converted = comment.body ? convert(adfToHtml(comment.body)) : { json: { type: "doc", content: [] }, text: "" };
      comments.push({
        externalId: comment.id,
        bodyJson: converted.json as Record<string, unknown>,
        bodyText: converted.text,
        author: comment.author
          ? {
              externalId: comment.author.accountId,
              displayName: comment.author.displayName,
              email: comment.author.emailAddress ?? undefined,
            }
          : undefined,
        createdAt: comment.created ?? undefined,
      });
    }

    const links: JiraSourceLink[] = [];
    for (const link of options.includeLinks === false ? [] : f.ticketlinks) {
      const other = link.outwardTicket?.key ?? link.inwardTicket?.key;
      if (!other) continue;
      const outward = Boolean(link.outwardTicket);
      const name = link.type.name.toLowerCase();
      if (outward && name === "blocks") links.push({ type: "blocks", targetKey: other });
      else if (!outward && name === "blocks") links.push({ type: "blocks", targetKey: other, reverse: true });
      else if (outward && name === "duplicates") links.push({ type: "duplicates", targetKey: other });
      else if (!outward && name === "duplicates") links.push({ type: "duplicates", targetKey: other, reverse: true });
      else if (!outward && name === "relates") links.push({ type: "relates", targetKey: other });
      else warnings.push({ code: "link.unsupported", message: `Link type "${link.type.name}" imported as relates`, item: ticket.key });
    }

    const attachments = [];
    if (options.includeAttachments !== false) {
      for (const attachment of f.attachment) {
        if (!attachment.content) {
          warnings.push({ code: "attachment.no-content", message: `${attachment.filename} has no download URL`, item: ticket.key });
          continue;
        }
        const url = new URL(attachment.content, client.baseUrl);
        try {
          attachments.push({ filename: attachment.filename, bytes: await client.getBytes(url.pathname + url.search) });
        } catch (error) {
          warnings.push({
            code: "attachment.failed",
            message: `Could not download ${attachment.filename}: ${(error as Error).message.slice(0, 120)}`,
            item: ticket.key,
          });
        }
      }
    }

    const storyPoints = options.storyPointsField ? Number((f as Record<string, unknown>)[options.storyPointsField]) : Number.NaN;

    tickets.push({
      key: ticket.key,
      projectKey: project.key,
      number,
      summary: f.summary,
      typeName: f.tickettype.name,
      statusName:
        f.status?.statusCategory?.key === "done"
          ? "Done"
          : f.status?.statusCategory?.key === "indeterminate"
            ? "In Progress"
            : (f.status?.name ?? "To Do"),
      priorityName: f.priority?.name ?? "Medium",
      assignee: f.assignee
        ? { externalId: f.assignee.accountId, displayName: f.assignee.displayName, email: f.assignee.emailAddress ?? undefined }
        : null,
      reporter: f.reporter
        ? { externalId: f.reporter.accountId, displayName: f.reporter.displayName, email: f.reporter.emailAddress ?? undefined }
        : null,
      created: f.created ?? null,
      updated: f.updated ?? null,
      labels: f.labels,
      descriptionJson: description?.json as Record<string, unknown> | null,
      descriptionText: description?.text ?? null,
      comments: [],
      commentDetails: comments,
      links,
      attachments,
      sprintName: null,
      parentKey: f.parent?.key ?? null,
      storyPoints: Number.isFinite(storyPoints) ? storyPoints : null,
    });
  }

  let sprintList: JiraSourceSprint[] = [];
  if (options.includeSprints) {
    const agile = await readSprints(client, project.id, warnings);
    sprintList = agile.sprints;
    for (const [ticketKey, sprintExternalId] of agile.membership) {
      const ticket = tickets.find((item) => item.key === ticketKey);
      if (!ticket) continue;
      ticket.sprintExternalId = sprintExternalId;
      ticket.sprintName = sprintList.find((sprint) => sprint.externalId === sprintExternalId)?.name ?? null;
    }
  }

  return { projectKey: project.key, tickets, sprints: sprintList, warnings };
}

const Boards = z.object({ values: z.array(z.object({ id: z.number().int() })).default([]) });
const Sprints = z.object({
  values: z
    .array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        state: z.string().default("future"),
        startDate: z.string().nullish(),
        endDate: z.string().nullish(),
        completeDate: z.string().nullish(),
        goal: z.string().nullish(),
      }),
    )
    .default([]),
});
const SprintTickets = z.object({ tickets: z.array(z.object({ key: z.string() })).default([]) });

/** Boards → sprints → membership through the Agile API (Jira Software). */
async function readSprints(
  client: AtlassianClient,
  projectId: string,
  warnings: { code: string; message: string; item?: string }[],
): Promise<{ sprints: JiraSourceSprint[]; membership: Map<string, string> }> {
  const membership = new Map<string, string>();
  const sprints: JiraSourceSprint[] = [];
  try {
    const boards = Boards.parse(await client.getJson("/rest/agile/1.0/board", { projectKeyOrId: projectId }));
    for (const board of boards.values) {
      let startAt = 0;
      for (;;) {
        const page = Sprints.extend({ isLast: z.boolean().optional() }).parse(
          await client.getJson(`/rest/agile/1.0/board/${board.id}/sprint`, { startAt, maxResults: 50 }),
        );
        for (const sprint of page.values) {
          const externalId = String(sprint.id);
          const state = sprint.state === "active" ? "active" : sprint.state === "closed" ? "closed" : "future";
          sprints.push({
            externalId,
            name: sprint.name,
            state,
            startDate: sprint.startDate,
            endDate: sprint.endDate,
            completeDate: sprint.completeDate,
            goal: sprint.goal,
          });
          const sprintTickets = SprintTickets.parse(
            await client.getJson(`/rest/agile/1.0/sprint/${sprint.id}/ticket`, { maxResults: 1000 }),
          );
          for (const ticket of sprintTickets.tickets) membership.set(ticket.key, externalId);
        }
        if (page.isLast || page.values.length === 0) break;
        startAt += page.values.length;
      }
    }
  } catch (error) {
    // A Jira Core instance has no Agile API; tickets still import without sprints.
    warnings.push({ code: "sprint.unavailable", message: `Sprint data unavailable: ${(error as Error).message.slice(0, 120)}` });
  }
  return { sprints, membership };
}

function convert(adfHtml: { html: string }): { json: unknown; text: string } {
  const { json } = htmlToTiptap(adfHtml.html);
  const text = json.content
    .map((block) => (block.content ?? []).map((node) => node.text ?? "").join(""))
    .join(" ")
    .trim();
  return { json, text };
}
