// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { aiChatMessages, aiChats } from "@/db/schema/ai-chat";
import { deleteChat, detachReference, getChat, listChats, MAX_CHATS_PER_PROJECT, saveQuestion, saveReply } from "@/lib/ai/chat-history";
import { replaceReferences, storedReferences } from "@/lib/ai/chat-references";
import { runCleanup } from "@/lib/jobs/cleanup";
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
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id });
  const scopeFor = async (userId: string) => ({
    ctx: await loadCtxForUser(userId, workspace.id),
    workspaceId: workspace.id,
    projectId: project.id,
  });
  return { owner, member, workspace, mine: await scopeFor(member.id), theirs: await scopeFor(owner.id) };
}

const ask = (chatId: string, messageId = "m1", content = "What is blocked?") => ({ chatId, messageId, content });

describe("chat history", () => {
  it("saves a conversation and keeps it private to its author", async () => {
    const { mine, theirs } = await setup();
    const chatId = crypto.randomUUID();
    const first = await saveQuestion(mine, ask(chatId));
    await saveReply({ chatId, seq: first.replySeq, content: "Nothing.", finishReason: "stop" });
    const second = await saveQuestion(mine, ask(chatId, "m2", "Sure?"));

    expect(second.messages.map((m) => m.content)).toEqual(["What is blocked?", "Nothing.", "Sure?"]);
    expect((await listChats(mine)).map((c) => c.title)).toEqual(["What is blocked?"]);
    expect(await listChats(theirs)).toEqual([]);
    await expect(getChat(theirs, chatId)).rejects.toThrow("Chat not found");
    await expect(saveQuestion(theirs, ask(chatId, "x"))).rejects.toThrow("Chat not found");
    await expect(deleteChat(theirs, chatId)).rejects.toThrow("Chat not found");

    await deleteChat(mine, chatId);
    expect(await db.select().from(aiChatMessages)).toEqual([]);
  });

  it("reuses the question on retry and refuses an older one", async () => {
    const { mine } = await setup();
    const chatId = crypto.randomUUID();
    const first = await saveQuestion(mine, ask(chatId));
    await saveReply({ chatId, seq: first.replySeq, content: "Half", finishReason: "error" });
    const again = await saveQuestion(mine, ask(chatId));
    // The half reply is not sent to the model, but stays saved until a new one overwrites it.
    expect(again.messages.map((m) => m.role)).toEqual(["user"]);
    expect((await getChat(mine, chatId)).messages.map((m) => m.role)).toEqual(["user", "assistant"]);

    await saveQuestion(mine, ask(chatId, "m2"));
    await expect(saveQuestion(mine, ask(chatId))).rejects.toThrow("already sent");
  });

  it("keeps the old answer until a retry replaces it, also after a reload", async () => {
    const { mine } = await setup();
    const chatId = crypto.randomUUID();
    const first = await saveQuestion(mine, { chatId, messageId: "m1", content: "Status?" });
    await saveReply({ chatId, seq: first.replySeq, content: "Old", finishReason: "stop" });

    const [question] = (await getChat(mine, chatId)).messages;
    expect(question?.id).toBe("m1");
    const again = await saveQuestion(mine, { chatId, messageId: "m1", content: "Status?" });
    expect(again.messages.map((m) => m.content)).toEqual(["Status?"]);
    expect((await getChat(mine, chatId)).messages.map((m) => m.content)).toEqual(["Status?", "Old"]);

    await saveReply({ chatId, seq: again.replySeq, content: "New", finishReason: "stop" });
    expect((await getChat(mine, chatId)).messages.map((m) => m.content)).toEqual(["Status?", "New"]);
  });

  it("detaches a reference only for the chat's author", async () => {
    const { mine, theirs } = await setup();
    const chatId = crypto.randomUUID();
    await saveQuestion(mine, { chatId, messageId: "m1", content: "Hi" });
    const ref = { kind: "ticket" as const, id: crypto.randomUUID() };
    await replaceReferences(chatId, [ref]);

    await detachReference(theirs, chatId, ref);
    expect(await storedReferences(chatId)).toEqual([ref]);
    await detachReference(mine, chatId, ref);
    expect(await storedReferences(chatId)).toEqual([]);
    await expect(detachReference(mine, crypto.randomUUID(), ref)).resolves.toBeUndefined();
  });

  it("keeps the newest chats only", async () => {
    const { mine } = await setup();
    const first = crypto.randomUUID();
    await saveQuestion(mine, ask(first));
    for (let i = 0; i < MAX_CHATS_PER_PROJECT; i += 1) await saveQuestion(mine, ask(crypto.randomUUID()));
    const kept = await listChats(mine);
    expect(kept).toHaveLength(MAX_CHATS_PER_PROJECT);
    expect(kept.map((c) => c.id)).not.toContain(first);
  });

  it("removes chats after 90 days and when the member is removed", async () => {
    const { owner, member, workspace, mine, theirs } = await setup();
    const old = crypto.randomUUID();
    await saveQuestion(mine, ask(old));
    await db
      .update(aiChats)
      .set({ updatedAt: new Date(Date.now() - 91 * 86_400_000) })
      .where(eq(aiChats.id, old));
    expect((await runCleanup()).aiChats).toBe(1);

    await saveQuestion(mine, ask(crypto.randomUUID()));
    await saveQuestion(theirs, ask(crypto.randomUUID()));
    await removeMember(await loadCtxForUser(owner.id, workspace.id), workspace.slug, member.id);
    expect((await db.select().from(aiChats)).map((c) => c.userId)).toEqual([owner.id]);
  });
});
