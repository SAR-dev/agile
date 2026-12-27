// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { aiChatFolders } from "@/db/schema/ai-chat";
import { createFolder, deleteFolder, listFolders, updateFolder } from "@/lib/ai/chat-folders";
import { listChats, moveChat, saveQuestion, setChatEmoji } from "@/lib/ai/chat-history";
import { MAX_CHAT_FOLDERS } from "@/lib/ai/chat-limits";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { removeMember } from "@/lib/workspaces/service";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id });
  const other = await createProject({ workspaceId: workspace.id, key: "OTHER" });
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id });
  const scopeFor = async (userId: string, projectId = project.id) => ({
    ctx: await loadCtxForUser(userId, workspace.id),
    workspaceId: workspace.id,
    projectId,
  });
  return {
    owner,
    member,
    workspace,
    mine: await scopeFor(member.id),
    elsewhere: await scopeFor(member.id, other.id),
    theirs: await scopeFor(owner.id),
  };
}

async function newChat(scope: Awaited<ReturnType<typeof setup>>["mine"]) {
  const chatId = crypto.randomUUID();
  await saveQuestion(scope, { chatId, messageId: "m1", content: "Status?" });
  return chatId;
}

const folder = (name: string) => ({ name, emoji: null });

describe("chat folders", () => {
  it("files a chat without moving it in time, and keeps it when the folder is deleted", async () => {
    const { mine } = await setup();
    const chatId = await newChat(mine);
    const [before] = await listChats(mine);
    const folderId = await createFolder(mine, { name: "  Release ", emoji: "🚀" });

    await moveChat(mine, chatId, folderId);
    await setChatEmoji(mine, chatId, "🔥");
    expect(await listFolders(mine)).toEqual([{ id: folderId, name: "Release", emoji: "🚀" }]);
    expect((await listChats(mine))[0]).toMatchObject({ folderId, emoji: "🔥", updatedAt: before?.updatedAt });

    await deleteFolder(mine, folderId);
    expect((await listChats(mine))[0]).toMatchObject({ id: chatId, folderId: null });
  });

  it("shares one person's folders between projects", async () => {
    const { mine, elsewhere } = await setup();
    const chatId = await newChat(mine);
    const folderId = await createFolder(elsewhere, folder("Shared"));
    await moveChat(mine, chatId, folderId);
    expect((await listFolders(mine)).map((item) => item.id)).toEqual([folderId]);
    expect((await listChats(mine))[0]).toMatchObject({ folderId });
  });

  it("refuses another person's folder", async () => {
    const { mine, theirs } = await setup();
    const chatId = await newChat(mine);
    const foreign = await createFolder(theirs, folder("Foreign"));
    await expect(moveChat(mine, chatId, foreign)).rejects.toThrow("Folder not found");
    await expect(updateFolder(mine, foreign, folder("x"))).rejects.toThrow("Folder not found");
    await expect(deleteFolder(mine, foreign)).rejects.toThrow("Folder not found");
    const own = await createFolder(mine, folder("Own"));
    await expect(moveChat(theirs, chatId, null)).rejects.toThrow("Chat not found");
    await expect(setChatEmoji(theirs, chatId, "🔥")).rejects.toThrow("Chat not found");
    await expect(updateFolder(mine, own, folder("  "))).rejects.toThrow("Enter a folder name.");
  });

  it("limits folders, also when two are created at once", async () => {
    const { mine } = await setup();
    for (let i = 1; i < MAX_CHAT_FOLDERS; i += 1) await createFolder(mine, folder(`F${i}`));
    const results = await Promise.allSettled([createFolder(mine, folder("a")), createFolder(mine, folder("b"))]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("removes a member's folders with their membership", async () => {
    const { owner, member, workspace, mine, theirs } = await setup();
    await createFolder(mine, folder("Mine"));
    await createFolder(theirs, folder("Theirs"));
    await removeMember(await loadCtxForUser(owner.id, workspace.id), workspace.slug, member.id);
    expect((await db.select({ name: aiChatFolders.name }).from(aiChatFolders)).map((row) => row.name)).toEqual(["Theirs"]);
  });
});
