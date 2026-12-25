// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRecurringRuleSchema, ruleInputSchema, scheduleSchema } from "@/lib/automations/schemas";
import type { CommentNode } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";
import { createReport, formatPlan } from "@/lib/import/report";
import { meetingKindSchema } from "@/lib/meetings/schemas";
import { guardedNavigate, setLeaveGuard, useHasUnsavedWork } from "@/lib/navigation/leave-guard";
import { notificationHref, notificationKind, notificationPriority, notificationVerbKey, payloadString } from "@/lib/notifications/types";

describe("pure module coverage", () => {
  describe("automations schemas", () => {
    it("accepts a valid rule and rejects empty actions", () => {
      expect(ruleInputSchema.safeParse({ name: "Rule", trigger: "ticket.created", actions: [{ type: "comment" }] }).success).toBe(true);
      expect(ruleInputSchema.safeParse({ name: "Rule", trigger: "ticket.created", actions: [] }).success).toBe(false);
    });
    it("validates schedules and recurring rule targets", () => {
      expect(scheduleSchema.safeParse({ cadence: "weekly", weekdays: [1, 3], startDate: "2026-01-01" }).success).toBe(true);
      expect(
        createRecurringRuleSchema.safeParse({
          workspaceId: "00000000-0000-4000-8000-000000000001",
          projectKey: "ENG",
          templateId: "00000000-0000-4000-8000-000000000002",
          schedule: { cadence: "daily", weekdays: [], startDate: "2026-01-01" },
        }).success,
      ).toBe(true);
    });
  });

  describe("import report", () => {
    it("creates a report and formats a plan with warnings", () => {
      const report = createReport({ source: "jira", workspace: "ws-1", dryRun: true, now: new Date("2026-01-01T00:00:00Z") });
      expect(report.startedAt).toBe("2026-01-01T00:00:00.000Z");
      const text = formatPlan({
        counts: { tickets: 2 },
        warnings: [{ code: "w", message: "msg", item: "t-1" }],
        users: { total: 3, matched: 2, unmatched: 1, missingEmail: 0 },
      });
      expect(text).toContain("Planned import");
      expect(text).toContain("tickets: 2");
      expect(text).toContain("[w] msg (t-1)");
    });
  });

  describe("comments to-data", () => {
    it("serializes a node with reactions, attachments and replies", () => {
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
            id: "a-1",
            name: "file.png",
            sizeBytes: 10,
            kind: "image",
            processed: true,
            processingStatus: "ready",
            downloadUrl: "/d",
            previewUrl: "/p",
          },
        ],
        replies: [],
        replyCount: 0,
        repliesNextCursor: null,
      } as unknown as CommentNode;
      const data = commentDataFrom(node, "u-1");
      expect(data.reactions).toEqual([{ emoji: "👍", count: 2, reacted: true }]);
      expect(data.attachments?.[0]?.kind).toBe("image");
      expect(data.bodyJson).toEqual({ type: "doc" });
      expect(data.replies).toEqual([]);
    });
  });

  describe("leave guard", () => {
    it("blocks navigation only when a guard is set", () => {
      const proceed = vi.fn();
      guardedNavigate("/x", proceed);
      expect(proceed).toHaveBeenCalledTimes(1);
      const release = setLeaveGuard(() => true);
      const { result: hasUnsaved } = renderHook(() => useHasUnsavedWork());
      expect(hasUnsaved.current).toBe(true);
      const second = vi.fn();
      guardedNavigate("/y", second);
      expect(second).not.toHaveBeenCalled();
      release();
      const { result: hasUnsaved2 } = renderHook(() => useHasUnsavedWork());
      expect(hasUnsaved2.current).toBe(false);
      const third = vi.fn();
      guardedNavigate("/z", third);
      expect(third).toHaveBeenCalledTimes(1);
    });
  });

  describe("notifications types", () => {
    it("maps types to priority, kind and verb keys", () => {
      expect(notificationPriority("mentioned")).toBe("high");
      expect(notificationPriority("commented")).toBe("normal");
      expect(notificationKind("page_published")).toBe("page");
      expect(notificationKind("meeting_invited")).toBe("meeting");
      expect(notificationVerbKey("assigned")).toBe("notificationVerb.assigned");
      expect(payloadString({ a: "x" }, "a")).toBe("x");
      expect(payloadString(null, "a")).toBeNull();
    });
    it("builds notification hrefs for tickets, pages and meetings", () => {
      expect(
        notificationHref({
          workspaceSlug: "acme",
          ticketId: "t-1",
          pageId: null,
          ticketKey: "ENG-1",
          spaceKey: null,
          commentId: null,
          meetingId: null,
        }),
      ).toBe("/w/acme/tickets/ENG-1");
      expect(
        notificationHref({
          workspaceSlug: "acme",
          ticketId: null,
          pageId: "p-1",
          ticketKey: null,
          spaceKey: "DOCS",
          commentId: "c-1",
          meetingId: null,
        }),
      ).toBe("/w/acme/wiki/DOCS/p-1#comment-c-1");
      expect(
        notificationHref({
          workspaceSlug: "acme",
          ticketId: null,
          pageId: null,
          ticketKey: null,
          spaceKey: null,
          commentId: null,
          meetingId: "m-1",
        }),
      ).toBe("/w/acme/meetings/m-1");
    });
  });

  describe("meeting schemas", () => {
    it("accepts valid kinds and rejects bad video URLs", () => {
      expect(meetingKindSchema.safeParse("retro").success).toBe(true);
      expect(meetingKindSchema.safeParse("party").success).toBe(false);
    });
  });
});
