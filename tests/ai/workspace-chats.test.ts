// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { listWorkspaceChats, saveQuestion, setPinned } from "@/lib/ai/chat-history";
import { loadCtxForUser } from "@/lib/permissions/ctx";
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
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ops = await createProject({ workspaceId: workspace.id, key: "OPS" });
  await createAiSettings({ workspaceId: workspace.id, userId: owner.id });
  const ask = async (userId: string, projectId: string | null, content: string) => {
    const chatId = crypto.randomUUID();
    const scope = { ctx: await loadCtxForUser(userId, workspace.id), workspaceId: workspace.id, projectId };
    await saveQuestion(scope, { chatId, messageId: "m1", content });
    return { chatId, scope };
  };
  const list = async (userId: string) => listWorkspaceChats(await loadCtxForUser(userId, workspace.id), workspace.id);
  return { owner, member, eng, ops, ask, list };
}

describe("listWorkspaceChats", () => {
  it("lists the person's own chats from every project and from none, pinned first", async () => {
    const { owner, member, eng, ops, ask, list } = await setup();
    const first = await ask(member.id, eng.id, "One");
    await ask(member.id, ops.id, "Two");
    await ask(member.id, null, "Three");
    await ask(owner.id, eng.id, "Not yours");
    await setPinned(first.scope, first.chatId, true);

    const chats = await list(member.id);
    expect(chats.map(({ title, projectKey, label }) => ({ title, projectKey, label }))).toEqual([
      { title: "One", projectKey: "ENG", label: "ENG" },
      { title: "Three", projectKey: null, label: null },
      { title: "Two", projectKey: "OPS", label: "OPS" },
    ]);
  });

  it("hides the chats of a project the person can no longer see", async () => {
    const { member, ops, ask, list } = await setup();
    await ask(member.id, ops.id, "Secret");
    await ask(member.id, null, "General");
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, ops.id));
    expect((await list(member.id)).map((chat) => chat.title)).toEqual(["General"]);
  });
});
