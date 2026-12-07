import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import type { CommentData, CommentReaction } from "@/components/issues/comment-item";
import type { MentionMember } from "@/components/issues/mention-popover";
import { AppFrame } from "@/components/shell/app-frame";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import * as attachmentService from "@/lib/attachments/service";
import { type CommentNode, listForIssue } from "@/lib/comments/service";
import * as issueService from "@/lib/issues/service";
import { parseIssueKey } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey } from "@/lib/utils";
import * as wikiService from "@/lib/wiki/service";
import * as workspaceService from "@/lib/workspaces/service";
import { IssuePageContent } from "./issue-page-client";

type Props = { params: Promise<{ ws: string; "KEY-N": string }> };

export const instant = false;

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Minimal TipTap JSON to HTML conversion; all text is escaped before rendering. */
function jsonToHtml(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as { type?: string; text?: string; attrs?: { level?: number; src?: string; alt?: string }; content?: unknown[] };
  const children = (node.content ?? []).map(jsonToHtml).join("");
  if (node.type === "text") return escapeHtml(node.text ?? "");
  if (node.type === "hardBreak") return "<br>";
  if (node.type === "paragraph") return `<p>${children || "<br>"}</p>`;
  if (node.type === "heading") return `<h${node.attrs?.level ?? 2}>${children}</h${node.attrs?.level ?? 2}>`;
  if (node.type === "bulletList") return `<ul>${children}</ul>`;
  if (node.type === "orderedList") return `<ol>${children}</ol>`;
  if (node.type === "listItem" || node.type === "taskItem") return `<li>${children}</li>`;
  if (node.type === "codeBlock") return `<pre>${children}</pre>`;
  if (node.type === "blockquote") return `<blockquote>${children}</blockquote>`;
  if (node.type === "image") {
    // Inline images only ever point at this workspace's attachment downloads;
    // anything else is dropped so saved HTML stays untrusted-safe.
    const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
    if (!/^\/api\/attachments\/[0-9a-f-]{36}\/download$/.test(src)) return "";
    const alt = escapeHtml(typeof node.attrs?.alt === "string" ? node.attrs.alt : "");
    return `<img src="${src}" alt="${alt}" loading="lazy" />`;
  }
  return children;
}

function descriptionHtml(issue: issueService.IssueDetail): string {
  const fromJson = issue.descriptionJson ? jsonToHtml(issue.descriptionJson) : "";
  if (fromJson) return fromJson;
  return issue.description
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return "";
}

function reactionsFrom(record: Record<string, string[]>, viewerId: string): CommentReaction[] {
  return Object.entries(record ?? {}).map(([emoji, ids]) => ({ emoji, count: ids.length, reacted: ids.includes(viewerId) }));
}

/** Turn service rows into plain, serializable data for the client discussion. */
function commentDataFrom(node: CommentNode, viewerId: string): CommentData {
  return {
    id: node.id,
    author: { id: node.author.id, name: node.author.name },
    body: node.body,
    createdAt: asString(node.createdAt),
    editedAt: node.editedAt ? asString(node.editedAt) : null,
    deletedAt: node.deletedAt ? asString(node.deletedAt) : null,
    reactions: reactionsFrom(node.reactions, viewerId),
    replies: node.replies.map((reply) => commentDataFrom(reply, viewerId)),
  };
}

export default async function IssuePage({ params }: Props) {
  const { ws, "KEY-N": keyParam } = await params;
  const parsed = parseIssueKey(keyParam);
  if (!parsed) notFound();
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const key = formatIssueKey(parsed.projectKey, parsed.number);
  const project = await projectService.getScoped(ctx, workspace.id, parsed.projectKey).catch(() => notFound());
  const issue = await issueService.getByKey(ctx, workspace.id, key).catch(() => notFound());

  const [members, labels, sprintRows, candidates, comments, attachmentViews, mentionedIn] = await Promise.all([
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
    issueService.listIssues(ctx, workspace.id, project.key),
    listForIssue(ctx, workspace.id, key).catch(() => []),
    attachmentService.listForIssue(ctx, issue.id).catch(() => []),
    wikiService.issueBacklinks(ctx, workspace.id, issue.id).catch(() => [] as wikiService.PageBacklinkView[]),
  ]);

  const people = members.map((member) => ({ id: member.id, name: member.name }));
  const mentionMembers: MentionMember[] = members.map(({ id, name, email }) => ({ id, name, email }));
  const threadComments = comments.map((node) => commentDataFrom(node, ctx.userId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sprintOptions = sprintRows.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    state: sprint.state === "active" ? ("active" as const) : sprint.state === "completed" ? ("completed" as const) : ("future" as const),
  }));
  const parents = candidates
    .filter((candidate) => candidate.id !== issue.id && (candidate.type === "epic" || issue.type === "subtask"))
    .map((candidate) => ({
      id: candidate.id,
      projectKey: candidate.projectKey,
      number: candidate.number,
      title: candidate.title,
    }));
  const breadcrumb = [workspace.name, project.key, issue.epicTitle ?? "Issue", key];

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="issue"
      breadcrumb={breadcrumb}
      projectKey={project.key}
    >
      <div className="p-5">
        <IssuePageContent
          ws={ws}
          workspaceId={workspace.id}
          issue={issue}
          descriptionHtml={descriptionHtml(issue)}
          attachments={attachmentViews}
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name }) => ({ id, name }))}
          parents={parents}
          mentionedIn={mentionedIn}
          discussion={{ comments: threadComments, members: mentionMembers, viewerId: ctx.userId, canModerate: workspace.role === "owner" }}
        />
      </div>
    </AppFrame>
  );
}
