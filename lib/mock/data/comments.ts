import type { Comment } from "@/lib/mock/types";
import { PEOPLE } from "./people";

export type CommentFixture = Comment & { workspaceId: string; ticketId: string };

const base = Date.parse("2026-11-20T09:00:00Z");
const at = (minutes: number) => new Date(base + minutes * 60_000).toISOString();
const person = (index: number) => PEOPLE[index % PEOPLE.length] ?? PEOPLE[0];

function root(index: number, body: string, replies: Comment[] = [], reaction = false): CommentFixture {
  return {
    id: `c-eng42-${index}`,
    workspaceId: "ws-acme",
    ticketId: "i-42",
    author: person(index),
    body,
    createdAt: at(index * 60),
    replies,
    replyCount: replies.length,
    repliesNextCursor: null,
    reactions: reaction ? [{ emoji: "👍", count: 1, reacted: false }] : [],
    attachments: [],
  };
}

const reply = (id: string, body: string, minutes: number): Comment => ({
  id,
  author: person(minutes),
  body,
  createdAt: at(minutes),
  replies: [],
  replyCount: 0,
  repliesNextCursor: null,
  reactions: [],
  attachments: [],
});

const by = ({ id, name }: { id: string; name: string }) => ({ id, name });

/** Older than every open root: it shows on page one only because it is pinned. */
const pinned: CommentFixture = {
  ...root(0, "Agreed: one input per digit, and a paste fills all six"),
  id: "c-eng42-pinned",
  createdAt: at(-120),
  pinnedAt: at(26 * 60),
  pinnedBy: by(person(1)),
};

const closed: CommentFixture = {
  ...root(1, "Should the boxes accept letters?", [reply("c-eng42-closed-r0", "No, digits only", -50)]),
  id: "c-eng42-closed",
  createdAt: at(-60),
  resolvedAt: at(25 * 60),
  resolvedBy: by(person(0)),
};

/**
 * 24 open roots (> one 20-row page) with one long thread, so demos can exercise
 * paging, plus one pinned and one closed thread.
 */
export const COMMENTS: CommentFixture[] = [
  pinned,
  closed,
  ...Array.from({ length: 23 }, (_, i) => root(i, `Demo comment ${i + 1} on the code input`, [], i === 3)),
  root(
    23,
    "Keyboard navigation is the last thing to check",
    Array.from({ length: 5 }, (_, i) => reply(`c-eng42-r${i}`, `Reply ${i + 1} about keyboard navigation`, 24 * 60 + i)),
    true,
  ),
];
