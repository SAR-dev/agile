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
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { contextImagePolicySchema, IMAGE_PROCESSING_KEY, invalidateImagePolicyCache } from "@/lib/images/policy";
import { downloadObjectToFile, ensureBucket, fetchObject, headObject, uploadObjectFromFile } from "@/lib/storage/s3";
import { contextVideoPolicySchema, invalidateVideoPolicyCache, VIDEO_PROCESSING_KEY } from "@/lib/videos/policy";
import { parseVideoSize } from "@/lib/videos/process";
import { createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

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
    async send() {}
  },
}));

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
  const issue = await createIssue({ projectId: project.id, reporterId: owner.id });
  return { owner, issueId: issue.id };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function setVideoPolicy(policy: Record<string, unknown>) {
  const parsed = contextVideoPolicySchema.parse(policy);
  const value = { contexts: { issue: parsed } };
  await db
    .insert(instanceSettings)
    .values({ key: VIDEO_PROCESSING_KEY, value })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value } });
  invalidateVideoPolicyCache();
}

async function setMaxVideoBytes(maxVideoBytes: number) {
  const value = { contexts: { issue: contextImagePolicySchema.parse({ maxVideoBytes }) } };
  await db
    .insert(instanceSettings)
    .values({ key: IMAGE_PROCESSING_KEY, value })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value } });
  invalidateImagePolicyCache();
}

async function uploadAndConfirm(user: { id: string }, issueId: string, filename: string, bytes: Buffer) {
  await login(user);
  const requested = await requestUploadAction({ issueId, filename, sizeBytes: bytes.length, mimeType: "video/mp4", context: "issue" });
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

beforeAll(async () => {
  await ensureBucket();
  dir = await mkdtemp(join(tmpdir(), "agile-video-confirm-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateImagePolicyCache();
  invalidateVideoPolicyCache();
});

describe("confirmUpload video processing", () => {
  it("stores the original unchanged while the policy is off", async () => {
    const s = await setup();
    const bytes = await makeVideo("off.mp4", "320x240", 10, 1);
    const view = await uploadAndConfirm(s.owner, s.issueId, "clip.mp4", bytes);
    expect(view.sizeBytes).toBe(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.originalSizeBytes).toBe(bytes.length);
  }, 60_000);

  it("compresses and resizes at confirm: smaller stored MP4, original size recorded", async () => {
    const s = await setup();
    await setVideoPolicy({ runAt: "server", maxWidth: 160, maxHeight: 120, crf: 35, keepIfSmaller: false });
    const bytes = await makeVideo("big.mp4", "640x480", 10, 1);
    const view = await uploadAndConfirm(s.owner, s.issueId, "clip.mp4", bytes);
    expect(view.mimeType).toBe("video/mp4");
    expect(view.sizeBytes).toBeLessThan(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.originalSizeBytes).toBe(bytes.length);
    expect(row?.sizeBytes).toBe(view.sizeBytes);
    expect((await headObject(row?.storageKey ?? ""))?.contentLength).toBe(view.sizeBytes);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 160, height: 120 });
  }, 60_000);

  it("enforces the maximum dimensions even when the resized result is larger", async () => {
    const s = await setup();
    await setVideoPolicy({ runAt: "server", maxWidth: 32, crf: 16, keepIfSmaller: true });
    const bytes = await makeVideo("tiny.mp4", "64x64", 51, 0.4);
    await uploadAndConfirm(s.owner, s.issueId, "clip.mp4", bytes);
    const [row] = await db.select().from(attachments);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 32, height: 32 });
  }, 60_000);

  it("never stores a result above the video upload limit", async () => {
    const s = await setup();
    const bytes = await makeVideo("limit.mp4", "64x64", 51, 0.4);
    await setMaxVideoBytes(bytes.length);
    await setVideoPolicy({ runAt: "server", maxWidth: 128, crf: 16, keepIfSmaller: false });
    const view = await uploadAndConfirm(s.owner, s.issueId, "clip.mp4", bytes);
    expect(view.sizeBytes).toBe(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.sizeBytes).toBeLessThanOrEqual(bytes.length);
    expect(await storedSize(row?.storageKey ?? "")).toEqual({ width: 64, height: 64 });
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
