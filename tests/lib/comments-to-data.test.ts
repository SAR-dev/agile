import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommentNode } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("commentDataFrom", () => {
  it("serializes node with reactions, attachments, replies", () => {
    const node = {
      id: "c-1",
      author: { id: "u-1", name: "Ada", avatarUrl: null },
      body: "hello",
      bodyJson: { type: "doc" },
      createdAt: new Date("2026-01-01T00:00:00Z"),
      editedAt: null,
      deletedAt: null,
      resolvedAt: null,
      resolvedBy: null,
      pinnedAt: null,
      pinnedBy: null,
      reactions: { "👍": ["u-1", "u-2"] },
      attachments: [
        {
          id: "a",
          name: "f.png",
          sizeBytes: 10,
          kind: "image",
          processed: true,
          processingStatus: null,
          downloadUrl: "/d",
          previewUrl: "/p",
        },
      ],
      replies: [],
      replyCount: 0,
    } as unknown as CommentNode;
    const out = commentDataFrom(node, "u-1");
    expect(out.reactions?.[0]).toMatchObject({ emoji: "👍", count: 2, reacted: true });
    expect(out.attachments?.[0]?.size).toBe(10);
    expect(out.bodyJson).toBeDefined();
    expect(out.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });
  it("omits empty bodyJson, handles null dates", () => {
    const node = {
      id: "c-2",
      author: { id: "u-2", name: "Bob", avatarUrl: "x" },
      body: "hi",
      bodyJson: {},
      createdAt: "2026-02-02",
      editedAt: new Date("2026-02-03T00:00:00Z"),
      deletedAt: null,
      resolvedAt: null,
      resolvedBy: null,
      pinnedAt: null,
      pinnedBy: null,
      reactions: {},
      attachments: null,
      replies: [],
    } as unknown as CommentNode;
    const out = commentDataFrom(node, "x");
    expect(out.bodyJson).toBeUndefined();
    expect(out.editedAt).toBe("2026-02-03T00:00:00.000Z");
    expect(out.attachments).toEqual([]);
    expect(out.replyCount).toBe(0);
  });
  it("japanese long text preserved in body", () => {
    const node = {
      id: "c-3",
      author: { id: "u", name: "名前", avatarUrl: null },
      body: "長い日本語テキスト".repeat(100),
      createdAt: new Date(),
      editedAt: null,
      deletedAt: null,
      resolvedAt: null,
      resolvedBy: null,
      pinnedAt: null,
      pinnedBy: null,
      reactions: {},
      attachments: [],
      replies: [],
    } as unknown as CommentNode;
    const out = commentDataFrom(node, "u");
    expect(out.body.length).toBeGreaterThan(100);
  });
});
