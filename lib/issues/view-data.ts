import { eq } from "drizzle-orm";
import type { MentionMember } from "@/components/issues/mention-popover";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import * as aiSettings from "@/lib/ai/settings-service";
import { listForIssue as listAttachmentsForIssue } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { listCustomActions } from "@/lib/automations/custom-actions";
import { listForIssuePage } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData } from "@/lib/comments/types";
import { type DevLinkView, listDevLinks } from "@/lib/devlinks/service";
import { getUploadLimitsSafe } from "@/lib/images/policy";
import { descriptionContent, type EditorJson } from "@/lib/issues/description";
import { getByKey, listIssues } from "@/lib/issues/read-model";
import type { IssueDetail } from "@/lib/issues/types";
import { listWorklogs, type WorklogView } from "@/lib/issues/worklogs";
import { logger } from "@/lib/logger";
import { type Ctx, can } from "@/lib/permissions/can";
import { type ComponentView, listComponents } from "@/lib/projects/components";
import { listFields, type ProjectFieldView } from "@/lib/projects/fields";
import { normalizeReactionEmojis } from "@/lib/projects/reaction-emojis";
import { listReleases, type ReleaseView } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey } from "@/lib/utils";
import { issueBacklinks } from "@/lib/wiki/read-model";
import type { PageBacklinkView } from "@/lib/wiki/types";
import { type IssueTypeView, listTypes } from "@/lib/workspaces/issue-types";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses, type StatusView } from "@/lib/workspaces/statuses";

/**
 * Everything the issue view needs, for both the full page and the side sheet.
 * One loader keeps the two containers honest: whatever the page shows, the panel
 * shows too, because they are handed the same data.
 */
export type IssueViewData = {
  ws: string;
  workspaceId: string;
  canModerate: boolean;
  /** The viewer may edit this issue, so checklist mutations are offered (B11). */
  canEditChecklist: boolean;
  /** The viewer may hand-confirm a Done move past open blockers (enforced blocking). */
  canOverrideBlocked: boolean;
  /** The workspace AI server is enabled and the viewer may use it. */
  aiEnabled: boolean;
  issue: IssueDetail;
  descriptionContent: string | EditorJson;
  attachments: AttachmentView[];
  people: { id: string; name: string }[];
  sprints: { id: string; name: string; state: "planned" | "active" | "completed" }[];
  labels: { id: string; name: string; color: string }[];
  parents: { id: string; projectKey: string; number: number; title: string }[];
  mentionedIn: { pageId: string; spaceKey: string; title: string }[];
  worklogs: WorklogView[];
  /** Manual custom actions available on this issue (D3). */
  customActions: { id: string; name: string }[];
  /** Emoji reactions offered on this project's comments, in picker order. */
  reactionEmojis: string[];
  /** Per-comment file limit from the admin upload settings (0 = unlimited). */
  commentMaxFiles: number;
  /** Linked dev objects (G1), newest first. */
  devLinks: DevLinkView[];
  statuses: StatusView[];
  types: IssueTypeView[];
  fields: ProjectFieldView[];
  releases: ReleaseView[];
  components: ComponentView[];
  discussion: {
    comments: CommentData[];
    members: MentionMember[];
    viewerId: string;
    canModerate: boolean;
    /** Cursor for loading older root threads, when more exist. */
    nextCursor: string | null;
    /** Closed root threads on the whole issue. */
    closedCount: number;
    /** The pinned summary thread, which is not in `comments`. */
    pinned: CommentData | null;
    /** Closing a thread: your own needs `issue:comment`, anyone else's `issue:edit`. */
    canCloseOwn: boolean;
    canCloseOthers: boolean;
    /** Pinning needs `issue:edit`. */
    canPin: boolean;
    /** Resolved `?comment=` permalink target to expand and scroll to. */
    focus?: import("@/lib/comments/read-model").CommentFocus | null;
  };
  breadcrumb: string[];
};

/** Optional view sections degrade to empty on failure, but never silently. */
function soft<T>(section: string, promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch((error) => {
    logger.error({ err: error, section }, "issue view section failed");
    return fallback;
  });
}

export async function getIssueViewData(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  opts: { commentId?: string } = {},
): Promise<IssueViewData> {
  const workspace = await workspaceService.getByIdScoped(ctx, workspaceId);
  const ws = workspace.slug;
  const parsed = key.split("-");
  const projectKey = parsed[0] ?? "";
  const project = await projectService.getScoped(ctx, workspace.id, projectKey);
  const issue = await getByKey(ctx, workspace.id, key);

  const [
    members,
    labels,
    sprintRows,
    candidates,
    comments,
    attachmentViews,
    mentionedIn,
    worklogViews,
    workspaceStatuses,
    workspaceTypes,
    projectFieldsList,
    projectReleases,
    projectComponentsList,
    aiConfig,
    customActionViews,
    devLinkViews,
  ] = await Promise.all([
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
    listIssues(ctx, workspace.id, project.key),
    soft("comments", listForIssuePage(ctx, workspace.id, key, { commentId: opts.commentId }), {
      roots: [],
      nextCursor: null,
      hasMore: false,
      focus: null,
      closedCount: 0,
      pinned: null,
    }),
    soft("attachments", listAttachmentsForIssue(ctx, issue.id), []),
    soft("backlinks", issueBacklinks(ctx, workspace.id, issue.id), [] as PageBacklinkView[]),
    soft("worklogs", listWorklogs(ctx, workspace.id, key), [] as WorklogView[]),
    soft("statuses", listStatuses(ctx, workspace.id), [] as StatusView[]),
    soft("types", listTypes(ctx, workspace.id), [] as IssueTypeView[]),
    soft("fields", listFields(ctx, workspace.id, project.key), [] as ProjectFieldView[]),
    soft("releases", listReleases(ctx, workspace.id, project.key), [] as ReleaseView[]),
    soft("components", listComponents(ctx, workspace.id, project.key), [] as ComponentView[]),
    aiSettings.getSettings(workspace.id),
    soft("customActions", listCustomActions(ctx, workspace.id, key), [] as { id: string; name: string }[]),
    soft("devLinks", listDevLinks(ctx, workspace.id, key), [] as DevLinkView[]),
  ]);

  const threadComments = comments.roots.map((node) => commentDataFrom(node, ctx.userId));

  // The real parent, even when it falls outside the candidate list the picker gets.
  const parents = candidates
    .filter((candidate) => candidate.id !== issue.id && (candidate.typeParentRule === "none" || issue.typeParentRule === "subtask"))
    .map((candidate) => ({
      id: candidate.id,
      projectKey: candidate.projectKey,
      number: candidate.number,
      title: candidate.title,
    }));
  if (issue.parentKey && !parents.some((parent) => formatIssueKey(parent.projectKey, parent.number) === issue.parentKey)) {
    const parent = await soft("parent", getByKey(ctx, workspace.id, issue.parentKey), null);
    if (parent) parents.unshift({ id: parent.id, projectKey: parent.projectKey, number: parent.number, title: parent.title });
  }

  return {
    ws,
    workspaceId: workspace.id,
    canModerate: workspace.role === "owner",
    canEditChecklist: can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id, ownerId: issue.reporter.id }),
    canOverrideBlocked: can(ctx, "issue:overrideBlocked", { workspaceId: workspace.id, projectId: project.id }),
    aiEnabled: aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id }),
    issue,
    descriptionContent: descriptionContent(issue),
    attachments: attachmentViews,
    people: members.map((member) => ({ id: member.id, name: member.name })),
    sprints: sprintRows.map((sprint) => ({ id: sprint.id, name: sprint.name, state: sprint.state })),
    labels: labels.map(({ id, name, color }) => ({ id, name, color })),
    parents,
    mentionedIn: mentionedIn.map((page) => ({ pageId: page.pageId, spaceKey: page.spaceKey, title: page.title })),
    worklogs: worklogViews,
    customActions: customActionViews,
    reactionEmojis: normalizeReactionEmojis(project.reactionEmojis),
    commentMaxFiles: (await getUploadLimitsSafe("comment")).maxFiles,
    devLinks: devLinkViews,
    statuses: workspaceStatuses,
    types: workspaceTypes,
    fields: projectFieldsList,
    releases: projectReleases,
    components: projectComponentsList,
    discussion: {
      comments: threadComments,
      nextCursor: comments.nextCursor,
      focus: comments.focus,
      closedCount: comments.closedCount,
      pinned: comments.pinned ? commentDataFrom(comments.pinned, ctx.userId) : null,
      canCloseOwn: can(ctx, "issue:comment", { workspaceId: workspace.id, projectId: project.id }),
      canCloseOthers: can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id }),
      canPin: can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id }),
      members: members.map(({ id, name, email }) => ({ id, name, email })),
      viewerId: ctx.userId,
      canModerate: workspace.role === "owner",
    },
    breadcrumb: [workspace.name, project.key, issue.epicTitle ?? "Issue", formatIssueKey(project.key, issue.number)],
  };
}
