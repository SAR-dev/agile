import { describe, expect, it, vi } from "vitest";
import type { DetailRow } from "@/lib/notifications/email-details";
import { notificationMessage } from "@/lib/notifications/email-details";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("notificationMessage", () => {
  it("builds ticket key and excerpt", () => {
    const row = {
      id: "n1",
      workspaceId: "w",
      type: "mentioned",
      workspaceSlug: "acme",
      actorName: "Ada",
      ticketId: "t",
      ticketNumber: 42,
      projectKey: "ENG",
      ticketTitle: "Fix bug",
      pageId: null,
      pageTitle: null,
      spaceKey: null,
      commentId: null,
      payload: { excerpt: "hello" },
    } as unknown as DetailRow;
    const out = notificationMessage(row);
    expect(out.ticketKey).toBe("ENG-42");
    expect(out.excerpt).toBe("hello");
    expect(out.actorName).toBe("Ada");
  });
  it("falls back to someone when actor missing, locale", () => {
    const row = {
      id: "n2",
      workspaceId: "w",
      type: "mentioned",
      workspaceSlug: "acme",
      actorName: null,
      ticketId: null,
      ticketNumber: null,
      projectKey: null,
      ticketTitle: null,
      pageId: null,
      pageTitle: "Page",
      spaceKey: null,
      commentId: null,
      payload: null,
    } as unknown as DetailRow;
    const out = notificationMessage(row, "ja");
    expect(out.actorName).toBe("誰か");
    expect(out.pageTitle).toBe("Page");
  });
});
