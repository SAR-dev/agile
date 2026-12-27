// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { spaces } from "@/db/schema/wiki";
import { createFolder, listFolders } from "@/lib/ai/chat-folders";
import { getChat, latestChatAbout, listChats, moveChat, saveQuestion } from "@/lib/ai/chat-history";
import { searchReferences } from "@/lib/ai/chat-references";
import { pageChatConfig } from "@/lib/ai/page-chat";
import { buildPageContext } from "@/lib/ai/page-context";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { publish } from "@/lib/wiki/drafts";
import { addPageComment } from "@/lib/wiki/page-comments";
import { archivePage, createPage } from "@/lib/wiki/pages";
import { createSpace, updateSpace } from "@/lib/wiki/spaces";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

const text = (value: string) => ({ type: "paragraph", content: [{ type: "text", text: value }] });

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const secret = await createProject({ workspaceId: workspace.id, key: "SEC" });
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id });
  const open = await createTicket({ projectId: project.id, title: "Login fails", type: "task" });
  const hidden = await createTicket({ projectId: secret.id, title: "Secret plan" });
  await restrictProject(secret.id);

  const ownerCtx = await loadCtxForUser(owner.id, workspace.id);
  const space = await createSpace(ownerCtx, workspace.id, { key: "TEAM", name: "Team" });
  const make = async (title: string, content: object[], parentId?: string) => {
    const page = await createPage(ownerCtx, workspace.id, space.key, { title, parentId });
    await publish(ownerCtx, workspace.id, space.key, page.id, { title, contentJson: { type: "doc", content } });
    return page;
  };
  const linked = await make("Gateway notes", [text("Restart the gateway.")]);
  const chip = (ticket: { number: number }, projectKey: string) => ({ type: "ticket", attrs: { projectKey, number: ticket.number } });
  const page = await make("Runbook", [
    text("Follow these steps."),
    { type: "paragraph", content: [chip(open, "ENG"), chip(hidden, "SEC"), { type: "pageLink", attrs: { pageId: linked.id } }] },
  ]);
  const child = await make("Rollback", [text("Undo the release.")], page.id);
  await addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: "Checked last week." });

  // Neither chat scope has a project: the space is not linked to one.
  const scopeFor = async (userId: string) => ({
    ctx: await loadCtxForUser(userId, workspace.id),
    workspaceId: workspace.id,
    projectId: null,
    projectKey: null,
  });
  return { workspace, project, space, page, child, linked, ownerCtx, mine: await scopeFor(member.id), theirs: await scopeFor(owner.id) };
}

const ask = (chatId: string, pageId: string) => ({
  chatId,
  messageId: "m1",
  content: "Why?",
  subject: { kind: "page" as const, id: pageId },
});

describe("page context", () => {
  it("reads the page, comments, children, links and only the tickets the reader can open", async () => {
    const { page, mine, theirs } = await setup();
    const context = await buildPageContext(mine, page.id);
    for (const part of ["Follow these steps.", "Checked last week.", "Undo the release.", "Restart the gateway.", "Login fails"]) {
      expect(context.block).toContain(part);
    }
    expect(context.block).not.toContain("Secret plan");
    expect(context.items.map((item) => item.label)).toEqual(["Runbook", "Rollback", "Gateway notes", "ENG-1"]);
    expect((await buildPageContext(theirs, page.id)).block).toContain("Secret plan");
  });

  it("leaves out child and linked pages the reader cannot open, and refuses an unreadable page", async () => {
    const { workspace, space, page, mine, ownerCtx } = await setup();
    await updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "none" });
    await expect(buildPageContext(mine, page.id)).rejects.toThrow("Page not found");
  });

  it("names what was cut", async () => {
    const { page, mine } = await setup();
    const context = await buildPageContext(mine, page.id, 10);
    expect(context.block).toBe("");
    expect(context.cut).toContain("ENG-1");
  });
});

describe("page chats without a project", () => {
  it("are saved, continued, filed and kept apart from project chats", async () => {
    const { page, mine, theirs } = await setup();
    const chatId = crypto.randomUUID();
    expect((await saveQuestion(mine, ask(chatId, page.id))).subject).toEqual({ kind: "page", id: page.id });
    expect(await latestChatAbout(mine, { kind: "page", id: page.id })).toBe(chatId);
    expect(await latestChatAbout(theirs, { kind: "page", id: page.id })).toBeNull();

    const folderId = await createFolder(mine, { name: "Docs", emoji: null });
    await moveChat(mine, chatId, folderId);
    expect((await listFolders(mine)).map((folder) => folder.id)).toEqual([folderId]);
    expect((await listChats(mine)).map((chat) => chat.id)).toEqual([chatId]);
  });

  it("are hidden once the page is archived or closed to the reader", async () => {
    const { workspace, space, page, child, mine, ownerCtx } = await setup();
    const archived = crypto.randomUUID();
    const restricted = crypto.randomUUID();
    await saveQuestion(mine, ask(archived, child.id));
    await saveQuestion(mine, ask(restricted, page.id));
    await archivePage(ownerCtx, workspace.id, space.key, child.id);
    expect((await listChats(mine)).map((chat) => chat.id)).toEqual([restricted]);

    await updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "none" });
    expect(await listChats(mine)).toEqual([]);
    await expect(getChat(mine, restricted)).rejects.toThrow("Chat not found");
    await expect(saveQuestion(mine, ask(crypto.randomUUID(), page.id))).rejects.toThrow("Page not found");
  });

  it("offer pages, not tickets, to attach", async () => {
    const { mine } = await setup();
    const found = await searchReferences(mine, "");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((item) => item.kind === "page")).toBe(true);
  });

  it("use the space's project only while the reader may use AI there", async () => {
    const { workspace, space, project, mine } = await setup();
    expect(await pageChatConfig(mine.ctx, workspace.id, space.id)).toMatchObject({ projectId: null, projectKey: null });

    await db.update(spaces).set({ projectId: project.id }).where(eq(spaces.id, space.id));
    expect(await pageChatConfig(mine.ctx, workspace.id, space.id)).toMatchObject({ projectId: project.id, projectKey: "ENG" });

    await restrictProject(project.id);
    const ctx = await loadCtxForUser(mine.ctx.userId, workspace.id);
    expect(await pageChatConfig(ctx, workspace.id, space.id)).toMatchObject({ projectId: null, projectKey: null });
  });
});
