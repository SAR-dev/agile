import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns, webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { mentions, notifications } from "@/db/schema/notifications";
import { tickets } from "@/db/schema/tickets";
import { createRule } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { setNow } from "@/lib/time";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  await db.update(users).set({ name: "Ada" }).where(eq(users.id, owner.id));
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const rule = (actions: unknown[]) =>
    createRule(ctx, workspace.id, {
      name: "rule",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "story" }],
      actions,
    });
  const ticket = (title: string) => create(ctx, workspace.id, { projectKey: "ENG", title, type: "story" });
  const outcomes = async () => {
    const [run] = await db.select().from(automationRuns).where(eq(automationRuns.workspaceId, workspace.id));
    return (run?.detail as { actions: { type: string; ok: boolean; error?: string }[] } | undefined)?.actions ?? [];
  };
  return { owner, workspace, ctx, rule, ticket, outcomes };
}

beforeEach(async () => {
  setNow(null);
  await resetTestDb();
});

describe("placeholders in rule actions", () => {
  it("fills comments, new tickets and notifications from the ticket as it is now", async () => {
    const { owner, workspace, rule, ticket, outcomes } = await setup();
    await rule([
      { type: "set_field", field: "priority", value: "highest" },
      { type: "add_comment", body: "{{ticket.key}} {{ticket.priority}} by {{actor.name}} on {{today}}" },
      { type: "create_ticket", ticketType: "subtask", asSubtask: true, title: "Test {{ticket.key}}", description: "{{ticket.title}}" },
      { type: "notify", to: "reporter", message: "{{reporter.name}}: {{ticket.status}}" },
    ]);
    setNow(new Date("2026-12-23T12:00:00Z"));
    const story = await ticket("Checkout");
    expect(await outcomes()).toHaveLength(4);
    expect((await outcomes()).filter((outcome) => !outcome.ok)).toEqual([]);
    const [comment] = await db.select().from(comments).where(eq(comments.ticketId, story.id));
    expect(comment?.bodyText).toBe(`${story.key} Highest by Ada on 2026-12-23`);
    const [child] = await db.select().from(tickets).where(eq(tickets.parentId, story.id));
    expect(child).toMatchObject({ title: `Test ${story.key}`, descriptionText: "Checkout" });
    const [notice] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.workspaceId, workspace.id), eq(notifications.type, "automation")));
    expect(notice?.userId).toBe(owner.id);
    expect(notice?.payload).toMatchObject({ excerpt: expect.stringMatching(/^Ada: \S/) });
  });

  it("does not let a title mention anyone", async () => {
    const { rule, ticket } = await setup();
    const other = await createUser();
    await rule([{ type: "add_comment", body: "Please check {{ticket.title}}" }]);
    await ticket(`ping @${other.email}`);
    expect(await db.select().from(mentions)).toEqual([]);
  });

  it("escapes chat values for the channel", async () => {
    const { owner, workspace, rule, ticket } = await setup();
    const [channel] = await db
      .insert(webhookSubscriptions)
      .values({
        workspaceId: workspace.id,
        url: "https://discord.com/api/webhooks/1/abcd",
        secret: "s",
        events: [],
        createdBy: owner.id,
      })
      .returning();
    await rule([{ type: "send_chat_message", subscriptionId: channel?.id, message: "New: {{ticket.title}}" }]);
    await ticket("[x](https://evil.test)");
    const [delivery] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.event, "automation.message"));
    expect(delivery?.payload).toMatchObject({ message: "New: \\[x\\](https://evil.test)" });
  });

  it("records a failure when nothing is left, and runs the other actions", async () => {
    const { rule, ticket, outcomes } = await setup();
    await rule([
      { type: "add_comment", body: "{{assignee.name}}" },
      { type: "add_comment", body: "still here" },
    ]);
    await ticket("Unassigned");
    expect((await outcomes()).map((outcome) => outcome.ok)).toEqual([false, true]);
  });

  it("rejects an unknown placeholder when the rule is saved", async () => {
    const { rule } = await setup();
    await expect(rule([{ type: "add_comment", body: "{{ticket.owner}}" }])).rejects.toBeInstanceOf(ValidationError);
  });
});
