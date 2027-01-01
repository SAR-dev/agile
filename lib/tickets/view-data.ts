import { eq } from "drizzle-orm";
import type { MentionMember } from "@/components/tickets/mention-popover";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import * as aiSettings from "@/lib/ai/settings-service";
import { listForTicket as listAttachmentsForTicket } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { findUserById } from "@/lib/auth/user";
import { listCustomActions } from "@/lib/automations/custom-actions";
import { listForTicketPage } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData } from "@/lib/comments/types";
import { type DevLinkView, listDevLinks } from "@/lib/devlinks/service";
import { getUploadLimitsSafe } from "@/lib/images/policy";
import { listBranchTargets } from "@/lib/integrations/connections";
import { logger } from "@/lib/logger";
import { type Ctx, can } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { type ComponentView, listComponents } from "@/lib/projects/components";
import { listFields, type ProjectFieldView } from "@/lib/projects/fields";
import { normalizeReactionEmojis } from "@/lib/projects/reaction-emojis";
import { listReleases, type ReleaseView } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { descriptionContent, type EditorJson } from "@/lib/tickets/description";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import type { TicketDetail } from "@/lib/tickets/types";
import { listWorklogs, type WorklogView } from "@/lib/tickets/worklogs";
import { formatTicketKey } from "@/lib/utils";
import { ticketBacklinks } from "@/lib/wiki/read-model";
import type { PageBacklinkView } from "@/lib/wiki/types";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses, type StatusView } from "@/lib/workspaces/statuses";
import { listTypes, type TicketTypeView } from "@/lib/workspaces/ticket-types";
import { listTransitionRules } from "@/lib/workspaces/transition-list";
import type { TransitionRule } from "@/lib/workspaces/transition-rules";

type ParentCandidate = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeColor: string;
  typeName: string;
};

function toParentOption({ id, projectKey, number, title, type, typeColor, typeName }: ParentCandidate): ParentCandidate {
  return { id, projectKey, number, title, type, typeColor, typeName };
}

/**
 * Everything the ticket view needs. `mode: "panel"` is the light docked-ticket
 * loader: it skips parent candidates, backlinks, worklogs, dev links, git branch
 * targets and upload limits, and trims labels to the ones on this ticket. The
 * returned shape is identical so both containers share one `TicketViewData`.
 */
export type TicketViewData = {
  ws: string;
  workspaceId: string;
  canModerate: boolean;
  /** The viewer may edit this ticket, so checklist mutations are offered (B11). */
  canEditChecklist: boolean;
  /** The viewer may hand-confirm a Done move past open blockers (enforced blocking). */
  canOverrideBlocked: boolean;
  /** The workspace AI server is enabled and the viewer may use it. */
  aiEnabled: boolean;
  /** For the Ask AI chat about this ticket; null when AI is off or not allowed in its project. */
  chat?: {
    projectId: string;
    projectKey: string;
    assistantName: string | null;
    pdfUploads: boolean;
    imageUploads: boolean;
    user?: { id: string; name: string; avatarUrl?: string | null };
  } | null;
  ticket: TicketDetail;
  descriptionContent: string | EditorJson;
  attachments: AttachmentView[];
  people: { id: string; name: string; deactivated?: boolean }[];
  sprints: { id: string; name: string; state: "planned" | "active" | "completed" }[];
  labels: { id: string; name: string; color: string }[];
  parents: ParentCandidate[];
  mentionedIn: { pageId: string; spaceKey: string; title: string }[];
  worklogs: WorklogView[];
  /** Manual custom actions available on this ticket (D3). */
  customActions: { id: string; name: string }[];
  /** Emoji reactions offered on this project's comments, in picker order. */
  reactionEmojis: string[];
  /** Per-comment file limit from the admin upload settings (0 = unlimited). */
  commentMaxFiles: number;
  /** Linked dev objects (G1), newest first. */
  devLinks: DevLinkView[];
  /** Mapped repositories this project can create a branch in (Phase 5); empty hides the button. */
  gitBranchTargets: { id: string; label: string }[];
  statuses: StatusView[];
  transitions: TransitionRule[];
  types: TicketTypeView[];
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
    /** Closed root threads on the whole ticket. */
    closedCount: number;
    /** The pinned summary thread, which is not in `comments`. */
    pinned: CommentData | null;
    /** Closing a thread: your own needs `ticket:comment`, anyone else's `ticket:edit`. */
    canCloseOwn: boolean;
    canCloseOthers: boolean;
    /** Pinning needs `ticket:edit`. */
    canPin: boolean;
    /** Resolved `?comment=` permalink target to expand and scroll to. */
    focus?: import("@/lib/comments/read-model").CommentFocus | null;
  };
  breadcrumb: string[];
};

/** Optional view sections degrade to empty on failure, but never silently. */
function soft<T>(section: string, promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch((error) => {
    logger.error({ err: error, section }, "ticket view section failed");
    return fallback;
  });
}

export async function getTicketViewData(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  opts: { commentId?: string; mode?: "page" | "panel" } = {},
): Promise<TicketViewData> {
  const panel = opts.mode === "panel";
  const workspace = await workspaceService.getByIdScoped(ctx, workspaceId);
  const ws = workspace.slug;
  const parsed = key.split("-");
  const projectKey = parsed[0] ?? "";
  const project = await projectService.getScoped(ctx, workspace.id, projectKey);
  const ticket = await getByKey(ctx, workspace.id, key);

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
    gitBranchTargetViews,
    transitionRules,
  ] = await Promise.all([
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
    panel ? Promise.resolve([] as Awaited<ReturnType<typeof listTickets>>) : listTickets(ctx, workspace.id, project.key),
    soft("comments", listForTicketPage(ctx, workspace.id, key, { commentId: opts.commentId }), {
      roots: [],
      nextCursor: null,
      hasMore: false,
      focus: null,
      closedCount: 0,
      pinned: null,
    }),
    soft("attachments", listAttachmentsForTicket(ctx, ticket.id), []),
    panel
      ? Promise.resolve([] as PageBacklinkView[])
      : soft("backlinks", ticketBacklinks(ctx, workspace.id, ticket.id), [] as PageBacklinkView[]),
    panel ? Promise.resolve([] as WorklogView[]) : soft("worklogs", listWorklogs(ctx, workspace.id, key), [] as WorklogView[]),
    soft("statuses", listStatuses(ctx, workspace.id), [] as StatusView[]),
    soft("types", listTypes(ctx, workspace.id), [] as TicketTypeView[]),
    soft("fields", listFields(ctx, workspace.id, project.key), [] as ProjectFieldView[]),
    soft("releases", listReleases(ctx, workspace.id, project.key), [] as ReleaseView[]),
    soft("components", listComponents(ctx, workspace.id, project.key), [] as ComponentView[]),
    aiSettings.getSettings(workspace.id),
    soft("customActions", listCustomActions(ctx, workspace.id, key), [] as { id: string; name: string }[]),
    panel ? Promise.resolve([] as DevLinkView[]) : soft("devLinks", listDevLinks(ctx, workspace.id, key), [] as DevLinkView[]),
    panel
      ? Promise.resolve([] as { id: string; label: string }[])
      : soft("gitBranchTargets", listBranchTargets(ctx, workspace.id, project.id), [] as { id: string; label: string }[]),
    panel
      ? Promise.resolve([] as TransitionRule[])
      : soft("transitions", listTransitionRules(ctx, workspace.id, project.id), [] as TransitionRule[]),
  ]);

  const mayChat = aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id, projectId: project.id });
  const user = mayChat ? await findUserById(ctx.userId) : null;

  const threadComments = comments.roots.map((node) => commentDataFrom(node, ctx.userId));

  // The real parent, even when it falls outside the candidate list the picker gets.
  const parents = candidates
    // Only what the server accepts: a subtask sits under a standard ticket, everything else under an epic.
    .filter(
      (candidate) =>
        candidate.id !== ticket.id && candidate.typeParentRule === (ticket.typeParentRule === "subtask" ? "epic_child" : "none"),
    )
    .map(toParentOption);
  if (!panel && ticket.parentKey && !parents.some((parent) => formatTicketKey(parent.projectKey, parent.number) === ticket.parentKey)) {
    const parent = await soft("parent", getByKey(ctx, workspace.id, ticket.parentKey), null);
    if (parent) parents.unshift(toParentOption(parent));
  }

  return {
    ws,
    workspaceId: workspace.id,
    canModerate: workspace.role === "owner",
    canEditChecklist: can(ctx, "ticket:edit", { workspaceId: workspace.id, projectId: project.id, ownerId: ticket.reporter.id }),
    canOverrideBlocked: can(ctx, "ticket:overrideBlocked", { workspaceId: workspace.id, projectId: project.id }),
    aiEnabled: aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id }),
    chat: mayChat
      ? {
          projectId: project.id,
          projectKey: project.key,
          assistantName: project.chatName,
          pdfUploads: aiConfig.allowPdfUploads,
          imageUploads: aiConfig.supportsImages,
          user: user ? { id: ctx.userId, name: user.name, avatarUrl: avatarSrc(ctx.userId, user.avatarKey) } : undefined,
        }
      : null,
    ticket,
    descriptionContent: descriptionContent(ticket),
    attachments: attachmentViews,
    people: members.map((member) => ({ id: member.id, name: member.name, deactivated: member.deactivatedAt !== null })),
    sprints: sprintRows.map((sprint) => ({ id: sprint.id, name: sprint.name, state: sprint.state })),
    labels: (panel ? labels.filter((label) => ticket.labels.some((assigned) => assigned.id === label.id)) : labels).map(
      ({ id, name, color }) => ({ id, name, color }),
    ),
    parents,
    mentionedIn: mentionedIn.map((page) => ({ pageId: page.pageId, spaceKey: page.spaceKey, title: page.title })),
    worklogs: worklogViews,
    customActions: customActionViews,
    reactionEmojis: normalizeReactionEmojis(project.reactionEmojis),
    commentMaxFiles: panel ? 0 : (await getUploadLimitsSafe("comment")).maxFiles,
    devLinks: devLinkViews,
    gitBranchTargets: gitBranchTargetViews,
    statuses: workspaceStatuses,
    transitions: transitionRules,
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
      canCloseOwn: can(ctx, "ticket:comment", { workspaceId: workspace.id, projectId: project.id }),
      canCloseOthers: can(ctx, "ticket:edit", { workspaceId: workspace.id, projectId: project.id }),
      canPin: can(ctx, "ticket:edit", { workspaceId: workspace.id, projectId: project.id }),
      members: members.map(({ id, name, email }) => ({ id, name, email })),
      viewerId: ctx.userId,
      canModerate: workspace.role === "owner",
    },
    breadcrumb: [workspace.name, project.key, ticket.epicTitle ?? "Ticket", formatTicketKey(project.key, ticket.number)],
  };
}
