import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import * as issueService from "@/lib/issues/service";
import { parseIssueKey } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey } from "@/lib/utils";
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
  const node = value as { type?: string; text?: string; attrs?: { level?: number }; content?: unknown[] };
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

  const [members, labels, sprintRows, candidates] = await Promise.all([
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
    issueService.listIssues(ctx, workspace.id, project.key),
  ]);

  const people = members.map((member) => ({ id: member.id, name: member.name }));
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
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name }) => ({ id, name }))}
          parents={parents}
        />
      </div>
    </AppFrame>
  );
}
