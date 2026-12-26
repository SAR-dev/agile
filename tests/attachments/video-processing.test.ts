import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmUploadAction, requestUploadAction } from "@/app/actions/attachments";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { instanceSettings } from "@/db/schema/settings";
import { workspaces } from "@/db/schema/workspaces";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { contextImagePolicySchema, IMAGE_PROCESSING_KEY, invalidateImagePolicyCache } from "@/lib/images/policy";
import { downloadObjectToFile, ensureBucket, fetchObject, headObject, uploadObjectFromFile } from "@/lib/storage/s3";
import { processVideoJob } from "@/lib/videos/job";
import { contextVideoPolicySchema, invalidateVideoPolicyCache, VIDEO_PROCESSING_KEY } from "@/lib/videos/policy";
import { parseVideoSize } from "@/lib/videos/process";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  sent: [] as { queue: string; data: { attachmentId: string } }[],
  queueDown: false,
  /** Runs after the encode, before the job switches the row: the mid-job window. */
  afterEncode: null as null | (() => Promise<unknown>),
  encodes: 0,
}));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async createQueue() {}
    async send(queue: string, data: { attachmentId: string }) {
      if (state.queueDown) throw new Error("queue unavailable");
      state.sent.push({ queue, data });
      return "job-id";
    }
  },
}));
vi.mock("@/lib/videos/stored", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/videos/stored")>();
  return {
    compressStoredVideo: async (args: Parameters<typeof real.compressStoredVideo>[0]) => {
      state.encodes += 1;
      const outcome = await real.compressStoredVideo(args);
      await state.afterEncode?.();
      return outcome;
    },
  };
});

let dir: string;

function ffmpeg(args: string[]): void {
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  execFileSync(ffmpegPath, ["-y", "-loglevel", "error", ...args]);
}

/** A generated H.264 MP4: `crf` controls how compressed the source already is. */
async function makeVideo(name: string, size: string, crf: number, seconds: number): Promise<Buffer> {
  const file = join(dir, name);
  ffmpeg([
    "-f",
    "lavfi",
    "-i",
    `testsrc=size=${size}:rate=${size === "64x64" ? 5 : 30}`,
    "-t",
    String(seconds),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-crf",
    String(crf),
    "-pix_fmt",
    "yuv420p",
    file,
  ]);
  return readFile(file);
}

/** Displayed size of the stored object, read back through ffmpeg's stream list. */
async function storedSize(storageKey: string) {
  const file = join(dir, `stored-${Math.random().toString(36).slice(2)}.mp4`);
  await writeFile(file, await fetchObject(storageKey));
  if (!ffmpegPath) throw new Error("ffmpeg binary is missing");
  return parseVideoSize(spawnSync(ffmpegPath, ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
  return { owner, ticketId: ticket.id };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function setVideoPolicy(policy: Record<string, unknown>) {
  const parsed = contextVideoPolicySchema.parse(policy);
  const value = { contexts: { ticket: parsed } };
  await db
    .insert(instanceSettings)
    .values({ key: VIDEO_PROCESSING_KEY, value })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value } });
  invalidateVideoPolicyCache();
}

async function setMaxVideoBytes(maxVideoBytes: number) {
  const value = { contexts: { ticket: contextImagePolicySchema.parse({ maxVideoBytes }) } };
  await db
    .insert(instanceSettings)
    .values({ key: IMAGE_PROCESSING_KEY, value })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value } });
  invalidateImagePolicyCache();
}

async function uploadAndConfirm(user: { id: string }, ticketId: string, filename: string, bytes: Buffer) {
  await login(user);
  const requested = await requestUploadAction({ ticketId, filename, sizeBytes: bytes.length, mimeType: "video/mp4", context: "ticket" });
  if (!requested.ok) throw new Error(`request failed: ${JSON.stringify(requested)}`);
  const put = await fetch(requested.data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": requested.data.contentType },
    body: new Uint8Array(bytes),
  });
  expect(put.status).toBe(200);
  const confirmed = await confirmUploadAction({ attachmentId: requested.data.attachmentId });
  if (!confirmed.ok) throw new Error(`confirm failed: ${JSON.stringify(confirmed)}`);
  return confirmed.data;
}

/** What the worker does with the queued job. */
async function runJob(retryCount = 0, retryLimit = 2) {
  const job = state.sent.at(-1);
  if (!job) throw new Error("nothing was queued");
  await processVideoJob({ id: "job-1", data: job.data, retryCount, retryLimit });
}

async function onlyRow() {
  const [row] = await db.select().from(attachments);
  if (!row) throw new Error("no attachment row");
  return row;
}

/** Uploads a large source with a policy that shrinks it. */
async function queuedUpload() {
  const s = await setup();
  await setVideoPolicy({ runAt: "server", maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false });
  const bytes = await makeVideo("queued.mp4", "640x480", 10, 1);
  const view = await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
  return { ...s, bytes, view, original: await onlyRow() };
}

beforeAll(async () => {
  await ensureBucket();
  dir = await mkdtemp(join(tmpdir(), "agile-video-confirm-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  state.jar.clear();
  state.sent.length = 0;
  state.queueDown = false;
  state.afterEncode = null;
  state.encodes = 0;
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateImagePolicyCache();
  invalidateVideoPolicyCache();
});

describe("confirmUpload video processing", () => {
  it("stores the original unchanged while the policy is off", async () => {
    const s = await setup();
    const bytes = await makeVideo("off.mp4", "320x240", 10, 1);
    const view = await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    expect(view.sizeBytes).toBe(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.originalSizeBytes).toBe(bytes.length);
  }, 60_000);

  it("compresses and resizes in the job: smaller stored MP4, original size recorded", async () => {
    const s = await setup();
    await setVideoPolicy({ runAt: "server", maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false });
    const bytes = await makeVideo("big.mp4", "640x480", 10, 1);
    await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    await runJob();
    const row = await onlyRow();
    const view = { sizeBytes: row.sizeBytes };
    expect(row.mimeType).toBe("video/mp4");
    expect(view.sizeBytes).toBeLessThan(bytes.length);
    expect(row?.originalSizeBytes).toBe(bytes.length);
    expect(row?.sizeBytes).toBe(view.sizeBytes);
    expect((await headObject(row?.storageKey ?? ""))?.contentLength).toBe(view.sizeBytes);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 160, height: 120 });
  }, 60_000);

  it("enforces the maximum dimensions even when the resized result is larger", async () => {
    const s = await setup();
    await setVideoPolicy({ runAt: "server", maxWidth: 32, crf: 16, keepIfSmaller: true });
    const bytes = await makeVideo("tiny.mp4", "64x64", 51, 0.4);
    await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    await runJob();
    const [row] = await db.select().from(attachments);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 32, height: 32 });
  }, 60_000);

  it("never stores a result above the video upload limit", async () => {
    const s = await setup();
    const bytes = await makeVideo("limit.mp4", "64x64", 51, 0.4);
    await setMaxVideoBytes(bytes.length);
    await setVideoPolicy({ runAt: "server", maxWidth: 128, crf: 16, keepIfSmaller: false });
    const view = await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    await runJob();
    expect(view.sizeBytes).toBe(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.sizeBytes).toBeLessThanOrEqual(bytes.length);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 64, height: 64 });
  }, 60_000);
});

describe("video job queueing", () => {
  it("returns the original as queued and enqueues once, without encoding in the request", async () => {
    const { view, bytes } = await queuedUpload();
    expect(view.processingStatus).toBe("queued");
    expect(view.sizeBytes).toBe(bytes.length);
    expect(state.sent).toEqual([{ queue: "video.process", data: { attachmentId: view.id } }]);
    expect(state.encodes).toBe(0);
  }, 60_000);

  it("keeps the original when the job cannot be queued", async () => {
    state.queueDown = true;
    const { view, original } = await queuedUpload();
    expect(view.processingStatus).toBeUndefined();
    expect(original.status).toBe("ready");
    expect(original.processingStatus).toBeNull();
  }, 60_000);

  it("queues nothing in sweep mode", async () => {
    env.JOB_DISPATCH = "sweep";
    try {
      const { view } = await queuedUpload();
      expect(view.processingStatus).toBeUndefined();
      expect(state.sent).toEqual([]);
    } finally {
      env.JOB_DISPATCH = "boss";
    }
  }, 60_000);

  it("queues nothing while the policy is off", async () => {
    const s = await setup();
    await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", await makeVideo("policy-off.mp4", "64x64", 30, 0.4));
    expect(state.sent).toEqual([]);
  }, 60_000);
});

describe("video job", () => {
  it("switches size, filename and key, deletes the old object and ignores a duplicate run", async () => {
    const { original } = await queuedUpload();
    await runJob();
    const row = await onlyRow();
    expect(row.processingStatus).toBeNull();
    expect(row.storageKey).not.toBe(original.storageKey);
    expect(row.filename).toBe("clip.mp4");
    expect(await headObject(original.storageKey)).toBeNull();
    expect((await headObject(row.storageKey))?.contentLength).toBe(row.sizeBytes);
    await runJob();
    expect(state.encodes).toBe(1);
  }, 60_000);

  it("keeps the original when the result does not fit the quota", async () => {
    const s = await setup();
    await setVideoPolicy({ runAt: "server", crf: 16, maxWidth: 32, keepIfSmaller: false });
    const bytes = await makeVideo("quota.mp4", "64x64", 51, 0.4);
    await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    const original = await onlyRow();
    await db.update(workspaces).set({ attachmentQuotaBytes: bytes.length });
    await runJob();
    const row = await onlyRow();
    expect(row.processingStatus).toBe("failed");
    expect(row.storageKey).toBe(original.storageKey);
    expect(await headObject(original.storageKey)).not.toBeNull();
    expect(await headObject(`${original.storageKey.replace(/\.mp4$/, "")}.opt-job-1-0.mp4`)).toBeNull();
  }, 60_000);

  it("discards the output when the attachment is deleted mid-job", async () => {
    const { original } = await queuedUpload();
    state.afterEncode = () => db.update(attachments).set({ deletedAt: new Date() });
    await runJob();
    const row = await onlyRow();
    expect(row.storageKey).toBe(original.storageKey);
    expect(await headObject(`${original.storageKey.replace(/\.mp4$/, "")}.opt-job-1-0.mp4`)).toBeNull();
  }, 60_000);

  it("re-queues while retries remain, then fails with the original kept", async () => {
    const { original } = await queuedUpload();
    state.afterEncode = async () => {
      throw new Error("boom");
    };
    await expect(runJob(0)).rejects.toThrow("boom");
    expect((await onlyRow()).processingStatus).toBe("queued");
    await expect(runJob(2)).rejects.toThrow("boom");
    const row = await onlyRow();
    expect(row.processingStatus).toBe("failed");
    expect(row.storageKey).toBe(original.storageKey);
    expect(await headObject(original.storageKey)).not.toBeNull();
  }, 60_000);

  it("marks dimension_limit_unmet as failed", async () => {
    const s = await setup();
    const bytes = await makeVideo("unmet.mp4", "64x64", 51, 0.4);
    await setMaxVideoBytes(bytes.length);
    await setVideoPolicy({ runAt: "server", maxWidth: 32, crf: 16, keepIfSmaller: true });
    await uploadAndConfirm(s.owner, s.ticketId, "clip.mp4", bytes);
    await runJob();
    expect((await onlyRow()).processingStatus).toBe("failed");
  }, 60_000);
});

describe("stuck video recovery", () => {
  it("fails rows older than an hour that have no live job, from the worker cleanup", async () => {
    await queuedUpload();
    const resolved = require.resolve("../../worker.js");
    vi.stubEnv("DATABASE_URL", env.TEST_DATABASE_URL);
    vi.stubEnv("RUSTFS_BUCKET", env.RUSTFS_BUCKET);
    delete require.cache[resolved];
    const worker = require("../../worker.js") as { handleOrphanAttachments: () => Promise<void> };
    try {
      await worker.handleOrphanAttachments();
      expect((await onlyRow()).processingStatus).toBe("queued");
      await db.update(attachments).set({ createdAt: new Date(Date.now() - 2 * 3_600_000) });
      await worker.handleOrphanAttachments();
      expect((await onlyRow()).processingStatus).toBe("failed");
    } finally {
      delete require.cache[resolved];
      vi.unstubAllEnvs();
    }
  }, 60_000);
});

describe("storage streaming helpers", () => {
  it("round-trips a file through downloadObjectToFile and uploadObjectFromFile byte for byte", async () => {
    const source = join(dir, "roundtrip-source.bin");
    const payload = Buffer.alloc(3 * 1024 * 1024 + 17, "agile");
    await writeFile(source, payload);
    const key = `tests/streaming/${Date.now()}.bin`;
    await uploadObjectFromFile(key, source, "application/octet-stream");
    expect((await headObject(key))?.contentLength).toBe(payload.length);
    const target = join(dir, "roundtrip-target.bin");
    await downloadObjectToFile(key, target);
    expect((await readFile(target)).equals(payload)).toBe(true);
  });

  it("fails clearly when the object does not exist", async () => {
    await expect(downloadObjectToFile("tests/streaming/missing", join(dir, "missing.bin"))).rejects.toThrow();
  });
});
