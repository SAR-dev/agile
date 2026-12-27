// @vitest-environment node
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { aiChatFolders, aiChats } from "@/db/schema/ai-chat";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  return { workspaceId: workspace.id, userId: owner.id };
}

const chat = (owner: { workspaceId: string; userId: string }) => ({ id: crypto.randomUUID(), title: "Q", ...owner });

describe("chat tables without a project", () => {
  it("accepts a chat and a folder with no project, and a chat about a ticket or page", async () => {
    const owner = await setup();
    await db.insert(aiChatFolders).values({ name: "General", ...owner });
    await db.insert(aiChats).values(chat(owner));
    await db.insert(aiChats).values({ ...chat(owner), subjectKind: "page", subjectId: crypto.randomUUID() });
    expect(await db.select().from(aiChats)).toHaveLength(2);
  });

  it("refuses half a subject and an unknown kind", async () => {
    const owner = await setup();
    const insert = (kind: string | null, id: string | null) =>
      db.execute(sql`insert into ai_chats (id, workspace_id, user_id, title, subject_kind, subject_id)
        values (${crypto.randomUUID()}, ${owner.workspaceId}, ${owner.userId}, 'Q', ${kind}, ${id})`);
    await expect(insert("ticket", null)).rejects.toMatchObject({ cause: { constraint: "ai_chats_subject_pair_check" } });
    await expect(insert(null, crypto.randomUUID())).rejects.toMatchObject({ cause: { constraint: "ai_chats_subject_pair_check" } });
    await expect(insert("sprint", crypto.randomUUID())).rejects.toMatchObject({ cause: { constraint: "ai_chats_subject_kind_check" } });
  });

  it("still refuses a project from another workspace, and an unknown workspace", async () => {
    const owner = await setup();
    const other = await setup();
    const project = await createProject({ workspaceId: other.workspaceId });
    await expect(db.insert(aiChats).values({ ...chat(owner), projectId: project.id })).rejects.toThrow();
    await expect(db.insert(aiChats).values(chat({ ...owner, workspaceId: crypto.randomUUID() }))).rejects.toThrow();
  });

  it("removes project-less chats and folders with their workspace", async () => {
    const owner = await setup();
    await db.insert(aiChatFolders).values({ name: "General", ...owner });
    await db.insert(aiChats).values(chat(owner));
    await db.execute(sql`delete from workspaces where id = ${owner.workspaceId}`);
    expect(await db.select().from(aiChats)).toEqual([]);
    expect(await db.select().from(aiChatFolders)).toEqual([]);
  });
});
