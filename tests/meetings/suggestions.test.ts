import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projects } from "@/db/schema/projects";
import { ticketLinks, tickets } from "@/db/schema/tickets";
import { pageVersions } from "@/db/schema/wiki";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { appendAgendaTopics, type TopicChip } from "@/lib/meetings/agenda-topics";
import { addAgendaTopics, createMeeting, getAgendaSuggestions } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { ticketRefsFromJson } from "@/lib/wiki/content";
import { saveDraft } from "@/lib/wiki/drafts";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const opts = { today: "2027-01-10", timeZone: "UTC" };

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  await createSpace(ctx, workspace.id, { key: "DOCS", name: "Docs" });
  const meeting = await createMeeting(ctx, workspace.id, {
    spaceKey: "DOCS",
    projectKey: "ENG",
    title: "Weekly",
    meetingDate: "2027-01-10",
    attendeeIds: [],
  });
  const ticket = (title: string, extra: Partial<Parameters<typeof createTicket>[0]> = {}) =>
    createTicket({ projectId: project.id, reporterId: owner.id, title, ...extra });
  const suggest = () => getAgendaSuggestions(ctx, workspace.id, meeting.id, opts);
  const add = (ticketNumbers: number[], confirmedAudience?: boolean) =>
    addAgendaTopics(ctx, workspace.id, { meetingId: meeting.id, ticketNumbers, confirmedAudience });
  const agendaRefs = async () => {
    const versions = await testDb
      .select()
      .from(pageVersions)
      .where(eq(pageVersions.pageId, meeting.agenda?.pageId ?? ""));
    const latest = versions.sort((a, b) => b.versionNumber - a.versionNumber)[0];
    return ticketRefsFromJson(latest?.contentJson).map((ref) => ref.number);
  };
  return { ctx, workspace, project, meeting, ticket, suggest, add, agendaRefs };
}

describe("agenda suggestions", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("groups blocked, overdue and recently done tickets, each once", async () => {
    const { ctx, ticket, suggest } = await setup();
    const blocker = await ticket("Blocker");
    const blocked = await ticket("Blocked and late", { dueDate: "2027-01-01" });
    await testDb
      .insert(ticketLinks)
      .values({ sourceTicketId: blocker.id, targetTicketId: blocked.id, type: "blocks", createdBy: ctx.userId });
    const late = await ticket("Late", { dueDate: "2027-01-09" });
    await ticket("Due today", { dueDate: "2027-01-10" });
    const done = await ticket("Done", { status: "done" });
    const old = await ticket("Done long ago", { status: "done" });
    await testDb
      .update(tickets)
      .set({ resolvedAt: new Date("2027-01-08T00:00:00Z") })
      .where(eq(tickets.id, done.id));
    await testDb
      .update(tickets)
      .set({ resolvedAt: new Date("2026-11-01T00:00:00Z") })
      .where(eq(tickets.id, old.id));

    const result = await suggest();
    expect(result?.widerAudience).toBe(false);
    expect(result?.blocked.map((t) => t.number)).toEqual([blocked.number]);
    expect(result?.overdue.map((t) => t.number)).toEqual([late.number]);
    expect(result?.done.map((t) => t.number)).toEqual([done.number]);
  });

  it("publishes the picked tickets once and stops offering them", async () => {
    const { ticket, suggest, add, agendaRefs } = await setup();
    const first = await ticket("First", { dueDate: "2027-01-01" });
    const second = await ticket("Second", { dueDate: "2027-01-02" });

    await expect(add([first.number])).resolves.toEqual({ added: 1, conflict: false });
    await expect(add([first.number, second.number])).resolves.toEqual({ added: 1, conflict: false });
    expect(await agendaRefs()).toEqual([first.number, second.number]);
    expect((await suggest())?.overdue).toEqual([]);
  });

  it("needs a confirmation for a restricted project", async () => {
    const { project, ticket, suggest, add, agendaRefs } = await setup();
    const late = await ticket("Secret", { dueDate: "2027-01-01" });
    await testDb.update(projects).set({ restricted: true }).where(eq(projects.id, project.id));

    expect((await suggest())?.widerAudience).toBe(true);
    await expect(add([late.number])).rejects.toBeInstanceOf(ValidationError);
    expect(await agendaRefs()).toEqual([]);
    await expect(add([late.number], true)).resolves.toMatchObject({ added: 1 });
  });

  it("offers and adds nothing to someone who cannot see the project", async () => {
    const { workspace, project, meeting, ticket } = await setup();
    const late = await ticket("Secret", { dueDate: "2027-01-01" });
    const outsider = await createUser({ name: "Outsider" });
    const ctx: Ctx = {
      userId: outsider.id,
      memberships: new Map([[workspace.id, "member"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set([project.id]),
      systemRole: "user",
    };

    await expect(getAgendaSuggestions(ctx, workspace.id, meeting.id, opts)).resolves.toBeNull();
    await expect(
      addAgendaTopics(ctx, workspace.id, { meetingId: meeting.id, ticketNumbers: [late.number], confirmedAudience: true }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses unknown ticket numbers, and keeps an unpublished draft", async () => {
    const { ctx, workspace, meeting, ticket, add } = await setup();
    const late = await ticket("Late", { dueDate: "2027-01-01" });
    await expect(add([late.number, 999])).rejects.toBeInstanceOf(NotFoundError);

    await saveDraft(ctx, workspace.id, "DOCS", meeting.agenda?.pageId ?? "", {
      title: "Weekly",
      contentJson: { type: "doc", content: [] },
      baseVersionId: null,
    } as never);
    await expect(add([late.number])).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("appendAgendaTopics", () => {
  const chip = (number: number): TopicChip => ({ type: "ticket", attrs: { projectKey: "ENG", number, title: "T", status: "todo" } });
  const heading = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
  const types = (doc: { content: { type?: string }[] }) => doc.content.map((block) => block.type);

  it("puts the list under the agenda heading and extends it next time", () => {
    const skeleton = { type: "doc", content: [heading("議題"), { type: "paragraph" }, heading("メモ"), { type: "paragraph" }] };
    const once = appendAgendaTopics(skeleton, [chip(1)]);
    expect(types(once)).toEqual(["heading", "bulletList", "heading", "paragraph"]);
    const twice = appendAgendaTopics(once, [chip(2)]);
    expect(types(twice)).toEqual(types(once));
    expect(ticketRefsFromJson(twice).map((ref) => ref.number)).toEqual([1, 2]);
  });

  it("appends at the end when there is no agenda heading", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] };
    expect(types(appendAgendaTopics(doc, [chip(1)]))).toEqual(["paragraph", "bulletList"]);
  });
});
