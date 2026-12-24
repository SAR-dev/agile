import type { CommentFocus } from "@/lib/comments/types";
import type { Person } from "./types";

/** Mirrors `CommentData` in lib/comments/types.ts (client discussion shape). */
export interface Comment {
  id: string;
  author: Person;
  body: string;
  createdAt: string;
  edited?: boolean;
  deleted?: boolean;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: { emoji: string; count: number; reacted?: boolean }[];
  attachments?: {
    id: string;
    name: string;
    size: number;
    kind: "image" | "file";
    downloadUrl: string;
    previewUrl?: string;
    processingStatus?: "queued" | "processing" | "failed";
  }[];
  resolvedAt?: string | null;
  resolvedBy?: { id: string; name: string } | null;
  pinnedAt?: string | null;
  pinnedBy?: { id: string; name: string } | null;
  replies: Comment[];
  replyCount?: number;
  repliesNextCursor?: string | null;
}

export type { CommentFocus };

/** Mirrors the root-page result of `listCommentsPageAction`. */
export interface CommentPage {
  roots: Comment[];
  nextCursor: string | null;
  hasMore: boolean;
  focus: CommentFocus | null;
  /** The pinned summary thread, on the first page only; it is in neither list. */
  pinned: Comment | null;
  /** Closed root threads on the whole ticket. */
  closedCount: number;
}

/** Mirrors the result of `listClosedCommentsPageAction`. */
export type ClosedCommentPage = Omit<CommentPage, "pinned" | "closedCount">;

/** Mirrors the reply-page result of `listRepliesPageAction`. */
export interface CommentRepliesPage {
  replies: Comment[];
  nextCursor: string | null;
  hasMore: boolean;
}
