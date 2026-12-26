import type { SpaceAccess } from "@/lib/permissions/can";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import type { TicketRef } from "./content";
import type { VerificationState } from "./verification-state";

export type { VerificationState };

export type SpaceView = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  icon: string | null;
  defaultAccess: SpaceAccess;
  access: SpaceAccess;
  archived: boolean;
  pageCount: number;
  updatedAt: string;
};

export type SpaceMemberView = { userId: string; name: string; email: string; avatarUrl?: string | null; access: SpaceAccess | null };

export type SpaceDetail = SpaceView & { members: SpaceMemberView[]; archivedPages: { id: string; title: string }[] };

export type PageNode = {
  id: string;
  parentId: string | null;
  title: string;
  rank: string | null;
  versionNumber: number | null;
  excerpt: string | null;
  editor: { id: string; name: string; avatarUrl?: string | null } | null;
  updatedAt: string;
  archived: boolean;
  /** Verification freshness badge state (C1). */
  verificationState: VerificationState;
  ownerName: string | null;
};

/**
 * Slim page-tree node for the shell sidebar (`listTreeNav`). Only what the tree
 * draws: no excerpt, editor or verification data, so it stays near 250 B/node.
 */
export type PageNavNode = {
  id: string;
  parentId: string | null;
  title: string;
  rank: string | null;
  archived: boolean;
  /** True when the page has its own access list (`inherit_space_access = false`); drawn as a lock. */
  restricted: boolean;
  /** True when at least one child exists; lets a lazy tree show an expander before the children are loaded. */
  hasChildren: boolean;
};

/** Result of `listTreeNav`: the whole tree, or only its first two levels when the space is large. */
export type PageNavTree = {
  nodes: PageNavNode[];
  /** True when children below the second level are fetched on expand (large space). */
  lazy: boolean;
};

export type RelatedTicket = {
  key: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
};

export type PageView = {
  id: string;
  title: string;
  contentJson: Record<string, unknown> | null;
  contentText: string | null;
  versionNumber: number | null;
  /** Id of the current published version; the base for draft conflict checks. */
  currentVersionId: string | null;
  editor: { id: string; name: string; avatarUrl?: string | null } | null;
  updatedAt: string;
  archived: boolean;
  /** Accountable owner (C1); null when unassigned. */
  owner: { id: string; name: string } | null;
  verifiedBy: { id: string; name: string } | null;
  verifiedAt: string | null;
  reviewDueOn: string | null;
  verificationState: VerificationState;
  canEdit: boolean;
  hasDraft: boolean;
  /** Ancestor chain, root first, ending at the page's direct parent. */
  ancestors: { id: string; title: string }[];
  ticketRefs: TicketRef[];
  /** Tickets referenced in the current version, with live status. */
  tickets: RelatedTicket[];
  /** False when space access does not apply and only `pagePermissions` grants count. */
  inheritSpaceAccess: boolean;
  /** Current per-page grants; populated only for viewers who may manage restrictions. */
  pagePermissions: PagePermissionView[];
  /** Total views across all days (no per-user tracking). */
  viewCount: number;
  /** Emoji reactions on the whole page. */
  reactions: PageReactionView[];
};

export type PagePermissionView = {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  access: "view" | "edit";
};

export type PageReactionView = {
  emoji: string;
  count: number;
  reacted: boolean;
};

export type RecentPageView = {
  id: string;
  spaceId: string;
  spaceKey: string;
  spaceName: string;
  title: string;
  excerpt: string | null;
  editorId: string | null;
  editorName: string | null;
  editorAvatarUrl?: string | null;
  updatedAt: string;
};

export type MyDraftView = {
  pageId: string;
  spaceId: string;
  spaceKey: string;
  spaceName: string;
  pageTitle: string;
  draftTitle: string | null;
  updatedAt: string;
};

export type DraftView = {
  title: string | null;
  contentJson: Record<string, unknown> | null;
  baseVersionId: string | null;
  /** The author's pre-merge document after a conflicting publish (null otherwise). */
  premergeContentJson: Record<string, unknown> | null;
  updatedAt: string;
};

export type PublishResult = {
  versionNumber: number;
  conflict: boolean;
  /** Conflict blocks present in the published merge (0 when clean). */
  conflictBlocks?: number;
  /** The merged document when it carries conflict blocks for manual resolution. */
  mergedDoc?: import("@/lib/editor/validate-content").EditorJson | null;
};

export type DraftListItem = {
  authorId: string;
  author: string;
  authorAvatarUrl?: string | null;
  title: string | null;
  updatedAt: string;
  baseVersionId: string | null;
};

export type VersionView = {
  id: string;
  versionNumber: number;
  title: string;
  message: string | null;
  authorId: string;
  author: string;
  authorAvatarUrl?: string | null;
  createdAt: string;
};

export type VersionDetail = VersionView & { contentJson: Record<string, unknown> };

export type PageBacklinkView = { pageId: string; spaceKey: string; title: string };

export type TemplateView = {
  id: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  contentJson: Record<string, unknown> | null;
  createdAt: string;
};

export type ClosedPageCommentPage = {
  roots: PageCommentView[];
  nextCursor: string | null;
  /** Resolved `?comment=` target; `closed` or `pinned` is set when its thread is not in the default list. */
  focus: { rootId: string; commentId: string; closed?: boolean; pinned?: boolean } | null;
};

/** `closedCount` covers the whole wiki page, not just the loaded threads. */
export type PageCommentPage = ClosedPageCommentPage & {
  /** The pinned summary thread, on the first page only; it is in neither list. */
  pinned: PageCommentView | null;
  closedCount: number;
  /** Text anchors of the closed threads, so their markers stay in the page while the threads are folded. */
  closedAnchors: ClosedPageCommentAnchor[];
};

export type ClosedPageCommentAnchor = { id: string; anchor: { from: number; to: number; quote: string }; resolved: true };

export type PageCommentReaction = { emoji: string; count: number; reacted?: boolean };

export type PageCommentView = {
  id: string;
  parentCommentId: string | null;
  authorId: string;
  author: string;
  authorAvatarUrl?: string | null;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  anchor: { from: number; to: number; quote: string } | null;
  resolved: boolean;
  resolvedAt: string | null;
  resolvedBy: { id: string; name: string } | null;
  pinnedAt: string | null;
  pinnedBy: { id: string; name: string } | null;
  createdAt: string;
  editedAt: string | null;
  reactions: PageCommentReaction[];
  replies: PageCommentView[];
};
