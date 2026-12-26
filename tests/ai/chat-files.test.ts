// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { aiChatFiles } from "@/db/schema/ai-chat";
import { chatFileProblem, MAX_CHAT_FILE_BYTES } from "@/lib/ai/chat-file-limits";
import {
  chatFileDownloadUrl,
  confirmChatFile,
  formatChatFiles,
  loadFileContext,
  removeChatFile,
  requestChatFile,
  sweepChatFiles,
} from "@/lib/ai/chat-files";
import { deleteChat, getChat, saveQuestion } from "@/lib/ai/chat-history";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { createAiSettings } from "../factories/ai";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const objects = new Map<string, Buffer>();
vi.mock("@/lib/attachments/virus-scan", () => ({ virusScanEffective: async () => ({ active: false }) }));
vi.mock("@/lib/storage/s3", () => ({
  presignPut: async (key: string) => `put:${key}`,
  presignGet: async (key: string) => `get:${key}`,
  headObject: async (key: string) => {
    const bytes = objects.get(key);
    return bytes ? { contentLength: bytes.length, contentType: null } : null;
  },
  fetchObject: async (key: string) => objects.get(key),
  fetchObjectStream: async () => null,
  deleteObject: async (key: string) => void objects.delete(key),
}));

beforeEach(async () => {
  objects.clear();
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
  return { mine: await scopeFor(member.id), theirs: await scopeFor(owner.id) };
}

type Scope = Awaited<ReturnType<typeof setup>>["mine"];

async function upload(scope: Scope, content: string | Buffer, filename = "notes.txt") {
  const bytes = Buffer.from(content);
  const { fileId, uploadUrl } = await requestChatFile(scope, { filename, sizeBytes: bytes.length });
  objects.set(uploadUrl.slice(4), bytes);
  await confirmChatFile(scope, fileId);
  return fileId;
}

const ask = (chatId: string, fileIds: string[], messageId = "m1", content = "Summarize") => ({ chatId, messageId, content, fileIds });
const DAY = 86_400_000;

describe("chat files", () => {
  it("accepts only small text types", () => {
    expect(chatFileProblem("a.MD", 1)).toBeNull();
    expect(chatFileProblem("a.pdf", 1)).toBe("type");
    expect(chatFileProblem("constructor", 1)).toBe("type");
    expect(chatFileProblem("a.txt", 0)).toBe("empty");
    expect(chatFileProblem("a.txt", MAX_CHAT_FILE_BYTES + 1)).toBe("size");
  });

  it("removes bytes that are not text", async () => {
    const { mine } = await setup();
    await expect(upload(mine, Buffer.from([0xff, 0xfe, 0x00]))).rejects.toThrow();
    await expect(upload(mine, "%PDF-1.7\n1 0 obj")).rejects.toThrow();
    expect(objects.size).toBe(0);
    expect(await db.select().from(aiChatFiles)).toEqual([]);
  });

  it("attaches to a question, keeps it on retry and edit, and hides it from others", async () => {
    const { mine, theirs } = await setup();
    const fileId = await upload(mine, "alpha");
    const chatId = crypto.randomUUID();
    await expect(saveQuestion(theirs, ask(crypto.randomUUID(), [fileId]))).rejects.toThrow();
    await expect(chatFileDownloadUrl(theirs, fileId)).rejects.toThrow("File not found");

    const saved = await saveQuestion(mine, ask(chatId, [fileId]));
    expect((await loadFileContext(saved.questionIds)).block).toContain("alpha");
    const edited = await saveQuestion(mine, ask(chatId, [], "m1", "Shorter"));
    expect((await loadFileContext(edited.questionIds)).block).toContain("alpha");
    expect((await getChat(mine, chatId)).messages[0]?.files).toEqual([{ id: fileId, name: "notes.txt", sizeBytes: 5 }]);
    expect(await chatFileDownloadUrl(mine, fileId)).toMatch(/^get:/);

    // Already on a question: neither reusable nor removable.
    await expect(saveQuestion(mine, ask(crypto.randomUUID(), [fileId]))).rejects.toThrow();
    await expect(removeChatFile(mine, fileId)).rejects.toThrow();
  });

  it("saves nothing when a file is not usable", async () => {
    const { mine } = await setup();
    const chatId = crypto.randomUUID();
    await expect(saveQuestion(mine, ask(chatId, [crypto.randomUUID()]))).rejects.toThrow();
    await expect(getChat(mine, chatId)).rejects.toThrow("Chat not found");
  });

  it("sweeps unsent files and those of deleted chats after a day, object included", async () => {
    const { mine } = await setup();
    const sent = await upload(mine, "sent");
    await upload(mine, "unsent");
    const chatId = crypto.randomUUID();
    await saveQuestion(mine, ask(chatId, [sent]));

    expect((await sweepChatFiles(new Date(Date.now() + 2 * DAY), async (key) => void objects.delete(key))).chatFiles).toBe(1);
    expect(await db.select().from(aiChatFiles).where(eq(aiChatFiles.id, sent))).toHaveLength(1);

    await deleteChat(mine, chatId);
    expect((await sweepChatFiles()).chatFiles).toBe(0);
    expect((await sweepChatFiles(new Date(Date.now() + 2 * DAY))).chatFiles).toBe(1);
    expect(objects.size).toBe(0);
  });

  it("shares the text cap and names what was cut", () => {
    const result = formatChatFiles(
      [
        { name: "a.txt", text: "x".repeat(50) },
        { name: "b.txt", text: "short" },
      ],
      20,
    );
    expect(result.shortened).toEqual(["a.txt"]);
    expect(result.block).toContain("short");
    expect(result.block).not.toContain("x".repeat(11));
  });
});
