/**
 * Reads a staged export and produces a plan: counts, warnings and the users the
 * source mentions. Pure file reading; no database access, so it is unit-testable.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { JiraReadResult } from "./jira-model";
import type { ImportCounts, ImportSource, ImportWarning } from "./types";
import type { SourceUser } from "./users";

export type SourcePlan = { counts: ImportCounts; warnings: ImportWarning[]; users: SourceUser[] };

type JiraTicket = {
  key: string;
  fields: {
    summary: string;
    tickettype: { name: string };
    priority: { name: string };
    assignee?: { accountId: string; displayName: string; emailAddress?: string } | null;
    reporter: { accountId: string; displayName: string; emailAddress?: string };
    labels: string[];
    parent?: { key: string };
    ticketlinks?: { id: string; type: { name: string }; inwardTicket?: { key: string }; outwardTicket?: { key: string } }[];
    attachment?: { id: string; filename: string }[];
    comment?: { comments: { id: string; author: { accountId: string; displayName: string; emailAddress?: string } }[] };
  };
};

type ConfluencePage = {
  id: string;
  title: string;
  parentId: string | null;
  bodyStorage: string;
  versions: { number: number; by: { accountId: string; displayName: string; emailAddress?: string } }[];
  comments: { id: string; author: { accountId: string; displayName: string; emailAddress?: string }; parentId: string | null }[];
  attachments: { id: string; filename: string }[];
};

const KNOWN_PRIORITIES = new Set(["Highest", "High", "Medium", "Low", "Lowest"]);
const KNOWN_MACROS = new Set([
  "code",
  "info",
  "note",
  "tip",
  "warning",
  "panel",
  "expand",
  "toc",
  "jira",
  "include",
  "excerpt",
  "children",
  "anchor",
  "task-list",
]);
const PAGE_TEXT_LIMIT = 20_000;

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

function jiraUser(user: { accountId: string; displayName: string; emailAddress?: string } | null | undefined): SourceUser[] {
  return user ? [{ externalId: user.accountId, displayName: user.displayName, emailAddress: user.emailAddress }] : [];
}

/** Counts, warnings and users for a Jira staging directory. */
export async function planJira(inputDir: string): Promise<SourcePlan> {
  const tickets = await readJson<JiraTicket[]>(path.join(inputDir, "jira/tickets.json"));
  const sprints = await readJson<{ id: number; name: string; state: string }[]>(path.join(inputDir, "jira/sprints.json"));
  const warnings: ImportWarning[] = [];
  const users: SourceUser[] = [];
  const counts: ImportCounts = {
    tickets: tickets.length,
    comments: 0,
    attachments: 0,
    links: 0,
    labels: 0,
    sprints: sprints.length,
    activeSprints: sprints.filter((sprint) => sprint.state === "active").length,
  };

  const types = new Map(tickets.map((ticket) => [ticket.key, ticket.fields.tickettype.name]));
  const seenLinks = new Set<string>();
  for (const ticket of tickets) {
    const { fields } = ticket;
    users.push(...jiraUser(fields.assignee), ...jiraUser(fields.reporter));
    counts.comments += fields.comment?.comments.length ?? 0;
    counts.attachments += fields.attachment?.length ?? 0;
    counts.links += fields.ticketlinks?.length ?? 0;
    counts.labels += fields.labels.length;
    for (const comment of fields.comment?.comments ?? []) users.push(...jiraUser(comment.author));

    if (!KNOWN_PRIORITIES.has(fields.priority.name)) {
      warnings.push({ code: "priority.unknown", message: `Unknown priority "${fields.priority.name}" maps to medium`, item: ticket.key });
    }
    if (fields.summary.length > 255) {
      warnings.push({ code: "title.truncated", message: "Summary is longer than 255 characters", item: ticket.key });
    }
    if (fields.assignee && !fields.assignee.emailAddress) {
      warnings.push({ code: "user.no-email", message: `Assignee "${fields.assignee.displayName}" has no visible email`, item: ticket.key });
    }
    if (fields.parent && types.get(fields.parent.key) === "Sub-task") {
      warnings.push({ code: "parent.invalid", message: "Sub-task parent is itself a sub-task; importing as top-level", item: ticket.key });
    }
    for (const link of fields.ticketlinks ?? []) {
      const other = link.inwardTicket?.key ?? link.outwardTicket?.key;
      if (!other) continue;
      if (other === ticket.key) {
        warnings.push({ code: "link.self", message: "Self link dropped", item: ticket.key });
        continue;
      }
      const pair = [ticket.key, other].sort().join(":");
      if (seenLinks.has(pair)) {
        warnings.push({ code: "link.duplicate", message: `Duplicate link to ${other} dropped`, item: ticket.key });
      }
      seenLinks.add(pair);
    }
  }
  return { counts, warnings, users };
}

/** The same plan for a CSV export. The CSV reader reads no links or attachments, so neither is counted. */
export function planJiraCsv({ tickets, warnings }: JiraReadResult): SourcePlan {
  const names = tickets
    .flatMap((ticket) => [ticket.assignee?.displayName, ticket.reporter?.displayName])
    .filter((name) => name !== undefined);
  return {
    counts: {
      tickets: tickets.length,
      comments: tickets.reduce((sum, ticket) => sum + ticket.comments.length, 0),
      labels: tickets.reduce((sum, ticket) => sum + ticket.labels.length, 0),
      sprints: new Set(tickets.flatMap((ticket) => ticket.sprintName ?? [])).size,
    },
    warnings,
    users: [...new Set(names)].map((name) => ({ externalId: name, displayName: name })),
  };
}

const ATTACHMENT_MACRO = /<ri:attachment[^>]*ri:filename="([^"]+)"/g;
const MACRO_NAME = /<ac:structured-macro[^>]*ac:name="([^"]+)"/g;

/** Counts, warnings and users for a Confluence staging directory. */
export async function planConfluence(inputDir: string): Promise<SourcePlan> {
  const pages = await readJson<ConfluencePage[]>(path.join(inputDir, "confluence/pages.json"));
  const warnings: ImportWarning[] = [];
  const users: SourceUser[] = [];
  const counts: ImportCounts = {
    pages: pages.length,
    versions: pages.reduce((sum, page) => sum + page.versions.length, 0),
    comments: pages.reduce((sum, page) => sum + page.comments.length, 0),
    attachments: pages.reduce((sum, page) => sum + page.attachments.length, 0),
  };

  const titles = new Map<string, number>();
  for (const page of pages) {
    for (const version of page.versions)
      users.push({ externalId: version.by.accountId, displayName: version.by.displayName, emailAddress: version.by.emailAddress });
    for (const comment of page.comments)
      users.push({
        externalId: comment.author.accountId,
        displayName: comment.author.displayName,
        emailAddress: comment.author.emailAddress,
      });
    const byId = new Map(page.comments.map((comment) => [comment.id, comment]));
    for (const comment of page.comments) {
      const parent = comment.parentId ? byId.get(comment.parentId) : null;
      if (parent?.parentId) {
        warnings.push({ code: "comment.deep-reply", message: "Reply to a reply is flattened to one level", item: comment.id });
      }
    }

    titles.set(page.title, (titles.get(page.title) ?? 0) + 1);
    if (page.bodyStorage.length > PAGE_TEXT_LIMIT) {
      warnings.push({
        code: "page.body-too-long",
        message: "Page body exceeds the description limits and will be truncated",
        item: page.id,
      });
    }
    const filenames = new Set(page.attachments.map((attachment) => attachment.filename));
    for (const match of page.bodyStorage.matchAll(ATTACHMENT_MACRO)) {
      if (!filenames.has(match[1] ?? "")) {
        warnings.push({ code: "page.missing-attachment", message: `ri:attachment "${match[1]}" has no file`, item: page.id });
      }
    }
    for (const match of page.bodyStorage.matchAll(MACRO_NAME)) {
      const name = match[1] ?? "";
      if (!KNOWN_MACROS.has(name)) {
        warnings.push({ code: "macro.unknown", message: `Unknown macro "${name}" is kept as a placeholder`, item: page.id });
      }
    }
  }
  for (const [title, count] of titles) {
    if (count > 1) warnings.push({ code: "page.duplicate-title", message: `${count} pages are titled "${title}"` });
  }
  return { counts, warnings, users };
}

export async function planSource(source: ImportSource, inputDir: string): Promise<SourcePlan> {
  return source === "jira" ? planJira(inputDir) : planConfluence(inputDir);
}
