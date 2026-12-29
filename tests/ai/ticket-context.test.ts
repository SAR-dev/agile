// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { tickets } from "@/db/schema/tickets";
import { getChat, latestChatAbout, listChats, removeSubject, saveQuestion } from "@/lib/ai/chat-history";
import { buildTicketContext, fitEntries } from "@/lib/ai/ticket-context";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { publish } from "@/lib/wiki/drafts";
import { createPage } from "@/lib/wiki/pages";
import { createSpace, updateSpace } from "@/lib/wiki/spaces";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createTicket, createTicketLink } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const secret = await createProject({ workspaceId: workspace.id, key: "SEC" });
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id });
  const ticket = await createTicket({ projectId: project.id, title: "Login fails", type: "epic" });
  const child = await createTicket({ projectId: project.id, title: "Child work", type: "task", parentId: ticket.id });
  const hidden = await createTicket({ projectId: secret.id, title: "Secret plan" });
  await createTicketLink({ sourceId: ticket.id, targetId: hidden.id, type: "blocks" });
  await restrictProject(secret.id);
  const scopeFor = async (userId: string) => ({
    ctx: await loadCtxForUser(userId, workspace.id),
    workspaceId: workspace.id,
    projectId: project.id,
    projectKey: project.key,
  });
  return { ticket, child, hidden, secret, mine: await scopeFor(member.id), theirs: await scopeFor(owner.id) };
}

const ticketSubject = (id: string) => ({ kind: "ticket" as const, id });
const ask = (chatId: string, ticketId?: string) => ({
  chatId,
  messageId: "m1",
  content: "Why?",
  subject: ticketId ? ticketSubject(ticketId) : undefined,
});

describe("ticket context", () => {
  it("leaves out linked tickets the reader cannot open", async () => {
    const { ticket, mine, theirs } = await setup();
    const member = await buildTicketContext(mine, ticket.id);
    expect(member.block).toContain("Login fails");
    expect(member.block).toContain("Child work");
    expect(member.block).not.toContain("Secret plan");
    expect(member.items.map((item) => item.detail)).toEqual(["Login fails", "Child work"]);
    expect((await buildTicketContext(theirs, ticket.id)).block).toContain("Secret plan");
  });

  it("includes a linked wiki page only while the reader may open it", async () => {
    const { ticket, mine, theirs } = await setup();
    const { ctx, workspaceId } = theirs;
    const space = await createSpace(ctx, workspaceId, { key: "TEAM", name: "Team" });
    const page = await createPage(ctx, workspaceId, space.key, { title: "Runbook" });
    await publish(ctx, workspaceId, space.key, page.id, {
      title: "Runbook",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Restart the gateway." }] }] },
    });
    await db
      .update(tickets)
      .set({ descriptionText: `See /w/x/wiki/TEAM/${page.id}` })
      .where(eq(tickets.id, ticket.id));
    expect((await buildTicketContext(mine, ticket.id)).block).toContain("Restart the gateway.");

    await updateSpace(ctx, workspaceId, space.key, { defaultAccess: "none" });
    const after = await buildTicketContext(mine, ticket.id);
    expect(after.block).not.toContain("Restart the gateway.");
    expect(after.items.some((item) => item.kind === "page")).toBe(false);
  });

  it("refuses a ticket of another project", async () => {
    const { hidden, mine, theirs } = await setup();
    await expect(buildTicketContext(mine, hidden.id)).rejects.toThrow("Ticket not found");
    await expect(buildTicketContext(theirs, hidden.id)).rejects.toThrow("Ticket not found");
  });

  it("keeps earlier entries first and names what was cut", () => {
    const ref = { kind: "ticket" as const, id: "a", label: "ENG-1", detail: "", path: "" };
    const fitted = fitEntries(
      [{ text: "x".repeat(500), ref, name: "ENG-1" }, { text: "comment" }, { text: "y".repeat(500), name: "ENG-2" }],
      520,
    );
    expect(fitted.block.length).toBeLessThanOrEqual(520);
    expect(fitted.items).toEqual([ref]);
    expect(fitted.cut).toEqual(["ENG-2"]);
  });
});

describe("ticket chats", () => {
  it("continues the author's chat about a ticket until the context is removed", async () => {
    const { ticket, mine, theirs } = await setup();
    const chatId = crypto.randomUUID();
    expect((await saveQuestion(mine, ask(chatId, ticket.id))).subject).toEqual(ticketSubject(ticket.id));
    expect(await latestChatAbout(mine, ticketSubject(ticket.id))).toBe(chatId);
    expect(await latestChatAbout(theirs, ticketSubject(ticket.id))).toBeNull();

    await removeSubject(theirs, chatId);
    expect((await getChat(mine, chatId)).subjectId).toBe(ticket.id);
    await removeSubject(mine, chatId);
    expect(await latestChatAbout(mine, ticketSubject(ticket.id))).toBeNull();
    expect((await saveQuestion(mine, ask(chatId, ticket.id))).subject).toBeNull();
  });

  it("does not create a chat about a ticket outside the project", async () => {
    const { hidden, mine } = await setup();
    await expect(saveQuestion(mine, ask(crypto.randomUUID(), hidden.id))).rejects.toThrow("Ticket not found");
    expect(await listChats(mine)).toEqual([]);
  });

  it("hides a chat once its ticket is deleted or moved away", async () => {
    const { ticket, child, secret, mine } = await setup();
    const deleted = crypto.randomUUID();
    const moved = crypto.randomUUID();
    await saveQuestion(mine, ask(deleted, ticket.id));
    await saveQuestion(mine, ask(moved, child.id));
    await db.update(tickets).set({ deletedAt: new Date() }).where(eq(tickets.id, ticket.id));
    await db.update(tickets).set({ parentId: null, projectId: secret.id, number: 99 }).where(eq(tickets.id, child.id));

    expect(await listChats(mine)).toEqual([]);
    await expect(getChat(mine, deleted)).rejects.toThrow("Chat not found");
    await expect(saveQuestion(mine, ask(moved))).rejects.toThrow("Chat not found");
  });
});
