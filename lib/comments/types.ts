import type { IssuePerson } from "@/components/issues/pickers/types";

export type CommentReaction = { emoji: string; count: number; reacted?: boolean };
export type CommentReply = { id: string; author: IssuePerson; body: string; createdAt: string; edited?: boolean; deleted?: boolean };
export type CommentAttachment = {
  id: string;
  name: string;
  size: number;
  kind: "image" | "file";
  downloadUrl: string /** Thumbnail for images. */;
  previewUrl?: string;
};

export type CommentData = CommentReply & {
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: CommentReaction[];
  /** Files linked to the comment; they are stored under the comment, not the issue. */
  attachments?: CommentAttachment[];
  replies?: CommentData[];
};
