// @vitest-environment node
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { workspaceAiSettings } from "@/db/schema/ai";
import { aiChatFiles } from "@/db/schema/ai-chat";
import { chatFileAccept, chatFileProblem, MAX_CHAT_FILE_BYTES } from "@/lib/ai/chat-file-limits";
import {
  chatFileDownloadUrl,
  confirmChatFile,
  formatChatFiles,
  loadChatImages,
  loadFileContext,
  removeChatFile,
  requestChatFile,
  sweepChatFiles,
} from "@/lib/ai/chat-files";
import { deleteChat, getChat, saveQuestion } from "@/lib/ai/chat-history";
import { extractPdfText } from "@/lib/ai/chat-pdf";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { createAiSettings } from "../factories/ai";
import { ENCRYPTED_PDF, makePdf } from "../factories/pdf";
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
  putObject: async (key: string, body: Buffer) => void objects.set(key, body),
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
  it("accepts only the listed types within their size limits", () => {
    expect(chatFileProblem("a.MD", 1)).toBeNull();
    const all = { pdf: true, images: true };
    expect(chatFileProblem("a.pdf", 1)).toBe("pdfOff");
    expect(chatFileProblem("a.pdf", 1, all)).toBeNull();
    expect(chatFileProblem("a.svg", 1, all)).toBe("type");
    expect(chatFileProblem("a.png", 1)).toBe("imagesOff");
    expect(chatFileProblem("a.png", 1, all)).toBeNull();
    expect(chatFileAccept({ pdf: false, images: false })).toBe(".txt,.md,.csv,.json,.log");
    expect(chatFileAccept({ pdf: true, images: false })).toBe(".txt,.md,.csv,.json,.log,.pdf");
    expect(chatFileProblem("constructor", 1)).toBe("type");
    expect(chatFileProblem("a.txt", 0)).toBe("empty");
    expect(chatFileProblem("a.txt", MAX_CHAT_FILE_BYTES.text + 1)).toBe("size");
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
    expect((await loadFileContext(mine.workspaceId, saved.questionIds)).block).toContain("alpha");
    const edited = await saveQuestion(mine, ask(chatId, [], "m1", "Shorter"));
    expect((await loadFileContext(mine.workspaceId, edited.questionIds)).block).toContain("alpha");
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

describe("chat PDFs", () => {
  const allow = (allowPdfUploads: boolean) => db.update(workspaceAiSettings).set({ allowPdfUploads });
  async function setupWithPdfs() {
    const scopes = await setup();
    await allow(true);
    return scopes;
  }

  it("refuses PDFs until allowed, and stops sending earlier ones once turned off", async () => {
    const { mine } = await setup();
    await expect(upload(mine, makePdf(["x"]), "a.pdf")).rejects.toMatchObject({ key: "ai.pdfOff" });

    await allow(true);
    const fileId = await upload(mine, makePdf(["kept back"]), "a.pdf");
    await allow(false);
    await expect(saveQuestion(mine, ask(crypto.randomUUID(), [fileId]))).rejects.toMatchObject({ key: "ai.pdfOff" });

    await allow(true);
    const saved = await saveQuestion(mine, ask(crypto.randomUUID(), [fileId]));
    await allow(false);
    expect((await loadFileContext(mine.workspaceId, saved.questionIds)).block).toBe("");
  });

  it("keeps the text of a PDF for the model", async () => {
    const { mine } = await setupWithPdfs();
    const fileId = await upload(mine, makePdf(["first page", "second page"]), "report.pdf");
    const saved = await saveQuestion(mine, ask(crypto.randomUUID(), [fileId]));
    const { block } = await loadFileContext(mine.workspaceId, saved.questionIds);
    expect(block).toContain("first page");
    expect(block).toContain("second page");
  });

  it.each([
    ["ai.pdfEncrypted", ENCRYPTED_PDF],
    ["ai.pdfScanned", makePdf([""])],
    ["ai.pdfPages", makePdf(Array.from({ length: 51 }, () => "x"))],
    ["ai.pdfUnreadable", Buffer.from("%PDF-1.7\nnot really")],
    ["ai.pdfUnreadable", Buffer.from("plain text named .pdf")],
  ])("refuses with %s and removes the upload", async (key, bytes) => {
    const { mine } = await setupWithPdfs();
    await expect(upload(mine, bytes, "bad.pdf")).rejects.toMatchObject({ key });
    expect(objects.size).toBe(0);
    expect(await db.select().from(aiChatFiles)).toEqual([]);
  });

  it("stops an extraction that runs too long", async () => {
    expect(await extractPdfText(makePdf(["slow"]), 1)).toEqual({ ok: false, problem: "timeout" });
  });
});

describe("chat images", () => {
  const allow = (supportsImages: boolean) => db.update(workspaceAiSettings).set({ supportsImages });
  const picture = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "white" } })
      .withExif({ IFD0: { Copyright: "private" } })
      .jpeg()
      .toBuffer();

  it("refuses images until the workspace allows them", async () => {
    const { mine } = await setup();
    await expect(upload(mine, await picture(10, 10), "a.jpg")).rejects.toMatchObject({ key: "ai.imagesOff" });
  });

  it("stores a smaller copy without metadata under a new key", async () => {
    const { mine } = await setup();
    await allow(true);
    const bytes = await picture(3000, 1000);
    const { fileId, uploadUrl } = await requestChatFile(mine, { filename: "wide.jpg", sizeBytes: bytes.length });
    objects.set(uploadUrl.slice(4), bytes);
    await confirmChatFile(mine, fileId);

    const [row] = await db.select().from(aiChatFiles);
    expect(row?.storageKey).not.toBe(uploadUrl.slice(4));
    expect([...objects.keys()]).toEqual([row?.storageKey]);
    const stored = await sharp(objects.get(row?.storageKey ?? "")).metadata();
    expect([stored.width, stored.height, stored.exif]).toEqual([1568, 523, undefined]);
    expect(row).toMatchObject({ mimeType: "image/jpeg", extractedText: null });
  });

  it("removes a file that only claims to be an image", async () => {
    const { mine } = await setup();
    await allow(true);
    await expect(upload(mine, "<svg xmlns='http://www.w3.org/2000/svg'/>", "a.png")).rejects.toMatchObject({ key: "ai.fileNotImage" });
    expect(objects.size).toBe(0);
  });

  it("gives the model the newest three, and none once images are turned off", async () => {
    const { mine } = await setup();
    await allow(true);
    const chatId = crypto.randomUUID();
    const send = async (messageId: string, names: string[]) => {
      const ids: string[] = [];
      for (const name of names) ids.push(await upload(mine, await picture(8, 8), name));
      return saveQuestion(mine, ask(chatId, ids, messageId));
    };
    await send("m1", ["1.jpg", "2.jpg"]);
    const saved = await send("m2", ["3.jpg", "4.jpg"]);

    const images = await loadChatImages(mine.workspaceId, saved.questionIds);
    expect(images.map((list) => list.map((image) => image.name))).toEqual([["2.jpg"], ["3.jpg", "4.jpg"]]);
    expect((await loadFileContext(mine.workspaceId, saved.questionIds)).block).toBe("");

    await allow(false);
    expect((await loadChatImages(mine.workspaceId, saved.questionIds)).flat()).toEqual([]);
  });

  it("does not attach an uploaded image after images are turned off", async () => {
    const { mine } = await setup();
    await allow(true);
    const fileId = await upload(mine, await picture(8, 8), "a.jpg");
    await allow(false);
    await expect(saveQuestion(mine, ask(crypto.randomUUID(), [fileId]))).rejects.toMatchObject({ key: "ai.imagesOff" });
  });
});
