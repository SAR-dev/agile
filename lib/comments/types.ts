import type { TicketPerson } from "@/components/tickets/pickers/types";

export type CommentReaction = { emoji: string; count: number; reacted?: boolean };
export type CommentReply = { id: string; author: TicketPerson; body: string; createdAt: string; edited?: boolean; deleted?: boolean };
export type CommentAttachment = {
  id: string;
  name: string;
  size: number;
  kind: "image" | "file";
  processed?: boolean;
  processingStatus?: "queued" | "processing" | "failed";
  downloadUrl: string /** Thumbnail for images. */;
  previewUrl?: string;
};

export type CommentData = CommentReply & {
  /** Rich-text document when the comment was written rich; absent/empty = plain text. */
  bodyJson?: Record<string, unknown>;
  editedAt?: string | null;
  deletedAt?: string | null;
  /** Set on a closed root thread. */
  resolvedAt?: string | null;
  resolvedBy?: { id: string; name: string } | null;
  /** Set on the root thread pinned as the summary. */
  pinnedAt?: string | null;
  pinnedBy?: { id: string; name: string } | null;
  reactions?: CommentReaction[];
  /** Files linked to the comment; they are stored under the comment, not the ticket. */
  attachments?: CommentAttachment[];
  replies?: CommentData[];
  /** Total replies under a root (roots only; replies loaded may be a subset). */
  replyCount?: number;
  /** Cursor for fetching older replies beyond the loaded preview, if any. */
  repliesNextCursor?: string | null;
};

/** Resolved `?comment=` permalink: the root thread and the comment to reveal. */
/** `closed` or `pinned` is set when the thread is not in the default list. */
export type CommentFocus = { rootId: string; commentId: string; closed?: boolean; pinned?: boolean };
