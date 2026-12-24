import type { CommentNode } from "./read-model";
import type { CommentData } from "./types";

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return "";
}

function reactionsFrom(record: Record<string, string[]>, viewerId: string) {
  return Object.entries(record ?? {}).map(([emoji, ids]) => ({
    emoji,
    count: ids.length,
    reacted: ids.includes(viewerId),
  }));
}

/** Turn service rows into plain, serializable data for the client discussion. */
export function commentDataFrom(node: CommentNode, viewerId: string): CommentData {
  return {
    id: node.id,
    author: { id: node.author.id, name: node.author.name, avatarUrl: node.author.avatarUrl ?? null },
    body: node.body,
    createdAt: asString(node.createdAt),
    editedAt: node.editedAt ? asString(node.editedAt) : null,
    deletedAt: node.deletedAt ? asString(node.deletedAt) : null,
    resolvedAt: node.resolvedAt ? asString(node.resolvedAt) : null,
    resolvedBy: node.resolvedBy,
    pinnedAt: node.pinnedAt ? asString(node.pinnedAt) : null,
    pinnedBy: node.pinnedBy,
    reactions: reactionsFrom(node.reactions, viewerId),
    attachments: (node.attachments ?? []).map((file) => ({
      id: file.id,
      name: file.name,
      size: file.sizeBytes,
      kind: file.kind,
      processed: file.processed,
      processingStatus: file.processingStatus,
      downloadUrl: file.downloadUrl,
      previewUrl: file.previewUrl,
    })),
    ...(node.bodyJson && Object.keys(node.bodyJson).length > 0 ? { bodyJson: node.bodyJson } : {}),
    replies: node.replies.map((reply) => commentDataFrom(reply, viewerId)),
    replyCount: node.replyCount ?? node.replies.length,
    repliesNextCursor: node.repliesNextCursor ?? null,
  };
}
