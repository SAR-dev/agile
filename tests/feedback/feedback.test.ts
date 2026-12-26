import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelFeedbackPhotoAction,
  confirmFeedbackPhotoAction,
  createFeedbackPostAction,
  createFeedbackReplyAction,
  deleteFeedbackPostAction,
  deleteFeedbackReplyAction,
  requestFeedbackPhotoAction,
  setFeedbackStatusAction,
  voteFeedbackPostAction,
} from "@/app/actions/feedback";
import { GET as photoGet } from "@/app/api/feedback/photos/[id]/route";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { feedbackPhotos, feedbackPosts, feedbackVotes } from "@/db/schema/feedback";
import { users } from "@/db/schema/identity";
import { instanceSettings } from "@/db/schema/settings";
import { getImageSettings, setImageSettings } from "@/lib/admin/service";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { getPhotoLimits } from "@/lib/feedback/photos";
import { getPost, listPosts } from "@/lib/feedback/posts";

import { listPostsSchema } from "@/lib/feedback/schemas";
import { invalidateImagePolicyCache } from "@/lib/images/policy";
import { runFeedbackPhotoCleanup } from "@/lib/jobs/cleanup";
import type { Ctx } from "@/lib/permissions/can";
import { ensureBucket, fetchObject, headObject } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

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

async function login(user: { id: string }) {
  state.jar.set(SESSION_COOKIE, (await createSession(user.id)).token);
}

const ctxFor = (user: { id: string }): Ctx => ({
  userId: user.id,
  memberships: new Map(),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

let author: { id: string };
let other: { id: string };
let admin: { id: string };

beforeAll(async () => {
  await ensureBucket();
});

beforeEach(async () => {
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateImagePolicyCache();
  state.jar.clear();
  author = await createUser({ name: "Author" });
  other = await createUser({ name: "Other" });
  admin = await createUser({ name: "Admin" });
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
  await login(author);
});

async function newPost(extra: Record<string, unknown> = {}) {
  const result = await createFeedbackPostAction({ kind: "bug", title: "Broken", body: "It broke", ...extra });
  if (!result.ok) throw new Error(result.error.message);
  return result.data.id;
}

async function setPolicy(feedback: Record<string, unknown>) {
  await db.insert(instanceSettings).values({ key: "image_processing", value: { contexts: { feedback } } });
  invalidateImagePolicyCache();
}

const jpegWithExif = (width = 40, height = 20) =>
  sharp({ create: { width, height, channels: 3, background: "#c33" } })
    .withExif({ IFD0: { Model: "SecretCamera" } })
    .jpeg()
    .toBuffer();

/** request, PUT and confirm, as the browser will. */
async function upload(bytes: Buffer, mimeType = "image/jpeg", filename = "shot.jpg") {
  const requested = await requestFeedbackPhotoAction({ filename, sizeBytes: bytes.length, mimeType });
  if (!requested.ok) return requested;
  const put = await fetch(requested.data.uploadUrl, {
    method: "PUT",
    headers: { "content-type": mimeType },
    body: new Uint8Array(bytes),
  });
  expect(put.ok).toBe(true);
  return confirmFeedbackPhotoAction({ photoId: requested.data.photoId });
}

async function uploaded(bytes?: Buffer) {
  const result = await upload(bytes ?? (await jpegWithExif()));
  if (!result.ok) throw new Error(result.error.message);
  return result.data.id;
}

const storedPhoto = async (id: string) => (await db.select().from(feedbackPhotos).where(eq(feedbackPhotos.id, id)))[0];

describe("permissions", () => {
  it("rejects every action without a session", async () => {
    const postId = await newPost();
    state.jar.clear();
    const id = crypto.randomUUID();
    const results = await Promise.all([
      createFeedbackPostAction({ kind: "bug", title: "t", body: "b" }),
      createFeedbackReplyAction({ postId, body: "b" }),
      voteFeedbackPostAction({ postId, voted: true }),
      setFeedbackStatusAction({ postId, status: "done" }),
      deleteFeedbackPostAction({ postId }),
      deleteFeedbackReplyAction({ replyId: id }),
      requestFeedbackPhotoAction({ filename: "a.png", sizeBytes: 10, mimeType: "image/png" }),
      confirmFeedbackPhotoAction({ photoId: id }),
      cancelFeedbackPhotoAction({ photoId: id }),
    ]);
    for (const result of results) expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });

  it("lets only the author or a system admin delete", async () => {
    const postId = await newPost();
    const reply = await createFeedbackReplyAction({ postId, body: "me too" });
    if (!reply.ok) throw new Error("reply failed");

    await login(other);
    expect(await deleteFeedbackReplyAction({ replyId: reply.data.id })).toMatchObject({ error: { code: "forbidden" } });
    expect(await deleteFeedbackPostAction({ postId })).toMatchObject({ error: { code: "forbidden" } });

    await login(admin);
    expect(await deleteFeedbackReplyAction({ replyId: reply.data.id })).toMatchObject({ ok: true });
    expect(await deleteFeedbackPostAction({ postId })).toMatchObject({ ok: true });
    await expect(getPost(ctxFor(author), postId)).rejects.toThrow("Not found");
    expect((await db.select().from(adminAudit)).map((row) => row.action).sort()).toEqual(["feedback:delete-post", "feedback:delete-reply"]);
  });

  it("lets the author delete their own post, after which it takes no replies or votes", async () => {
    const postId = await newPost();
    expect(await deleteFeedbackPostAction({ postId })).toMatchObject({ ok: true });
    expect(await createFeedbackReplyAction({ postId, body: "late" })).toMatchObject({ error: { code: "not_found" } });
    expect(await voteFeedbackPostAction({ postId, voted: true })).toMatchObject({ error: { code: "not_found" } });
  });

  it("lets only a system admin set status", async () => {
    const postId = await newPost();
    expect(await setFeedbackStatusAction({ postId, status: "done" })).toMatchObject({ error: { code: "forbidden" } });
    await login(admin);
    expect(await setFeedbackStatusAction({ postId, status: "planned" })).toMatchObject({ ok: true });
    expect((await getPost(ctxFor(author), postId)).status).toBe("planned");
  });

  it("writes nothing for invalid input", async () => {
    expect(await createFeedbackPostAction({ kind: "other", title: " ", body: "" })).toMatchObject({ error: { code: "validation" } });
    expect(await db.select().from(feedbackPosts)).toHaveLength(0);
  });

  it("rate limits posting", async () => {
    for (let i = 0; i < 10; i += 1) await newPost();
    expect(await createFeedbackPostAction({ kind: "bug", title: "t", body: "b" })).toMatchObject({ error: { code: "rate_limited" } });
  });
});

describe("votes and lists", () => {
  it("counts one vote per user, even when sent concurrently", async () => {
    const postId = await newPost();
    await Promise.all([1, 2, 3].map(() => voteFeedbackPostAction({ postId, voted: true })));
    expect(await db.select().from(feedbackVotes)).toHaveLength(1);
    await expect(db.insert(feedbackVotes).values({ postId, userId: author.id })).rejects.toThrow();
    expect(await voteFeedbackPostAction({ postId, voted: false })).toMatchObject({ data: { votes: 0 } });
  });

  it("sorts by votes or newest and filters by kind and status", async () => {
    const first = await newPost();
    const second = await newPost({ kind: "feature" });
    await voteFeedbackPostAction({ postId: first, voted: true });
    const list = async (input: Record<string, unknown>) =>
      (await listPosts(ctxFor(author), listPostsSchema.parse(input))).items.map((item) => item.id);
    expect(await list({})).toEqual([first, second]);
    expect(await list({ sort: "newest" })).toEqual([second, first]);
    expect(await list({ kind: "feature" })).toEqual([second]);
    expect(await list({ status: "done" })).toEqual([]);
    const [top] = (await listPosts(ctxFor(author), listPostsSchema.parse({}))).items;
    expect(top).toMatchObject({ votes: 1, voted: true, replies: 0, authorName: "Author" });
  });

  it("returns a preview for the list and marks replies from system admins", async () => {
    const postId = await newPost();
    await login(admin);
    await createFeedbackReplyAction({ postId, body: "Planned." });
    const [item] = (await listPosts(ctxFor(author), listPostsSchema.parse({}))).items;
    expect(item?.excerpt.length).toBeGreaterThan(0);
    expect(item?.photoCount).toBe(0);
    const [reply] = (await getPost(ctxFor(author), postId)).replyList;
    expect(reply?.byAdmin).toBe(true);
    expect(reply).not.toHaveProperty("authorRole");
  });
});

describe("photos", () => {
  it("resizes, converts to WebP, strips camera data and leaves no incoming object", async () => {
    const source = await jpegWithExif(3000, 1500);
    expect((await sharp(source).metadata()).exif).toBeDefined();
    const id = await uploaded(source);
    const row = await storedPhoto(id);
    expect(row).toMatchObject({ status: "ready", mimeType: "image/webp", filename: "shot.webp" });
    const meta = await sharp(await fetchObject(row?.storageKey ?? "")).metadata();
    expect(meta).toMatchObject({ width: 1920, height: 960 });
    expect(meta.exif).toBeUndefined();
    expect(row?.storageKey).not.toContain("/incoming/");
  });

  it("still strips camera data when compression is off", async () => {
    await setPolicy({ runAt: "off", stripMetadata: true });
    const row = await storedPhoto(await uploaded());
    expect(row?.mimeType).toBe("image/jpeg");
    expect((await sharp(await fetchObject(row?.storageKey ?? "")).metadata()).exif).toBeUndefined();
  });

  it("rejects SVG content sent as PNG and unreadable images, keeping nothing", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(await upload(svg, "image/png", "a.png")).toMatchObject({ ok: false, error: { code: "validation" } });
    const broken = (await jpegWithExif()).subarray(0, 40);
    expect(await upload(broken)).toMatchObject({ ok: false, error: { code: "validation" } });
    expect(await db.select().from(feedbackPhotos)).toHaveLength(0);
  });

  it("refuses other types at request time", async () => {
    const result = await requestFeedbackPhotoAction({ filename: "a.svg", sizeBytes: 10, mimeType: "image/svg+xml" });
    expect(result).toMatchObject({ error: { code: "validation" } });
  });

  it("enforces the size limit, the off switch and the per-user storage cap", async () => {
    const request = (sizeBytes: number) => requestFeedbackPhotoAction({ filename: "a.png", sizeBytes, mimeType: "image/png" });
    expect(await request(5 * 1024 * 1024 + 1)).toMatchObject({ error: { fields: { sizeBytes: "tooLarge" } } });

    await setPolicy({ maxUserStorageBytes: 1024 * 1024 });
    expect(await request(700 * 1024)).toMatchObject({ ok: true });
    expect(await request(700 * 1024)).toMatchObject({ error: { code: "validation" } });
    await login(other);
    expect(await request(700 * 1024)).toMatchObject({ ok: true });

    await db.delete(instanceSettings);
    await setPolicy({ maxFiles: 0 });
    expect(await request(10)).toMatchObject({ error: { code: "validation" } });
  });

  it("limits photos per post and writes nothing when over", async () => {
    await setPolicy({ maxFiles: 1 });
    const photoIds = [await uploaded(), await uploaded()];
    const result = await createFeedbackPostAction({ kind: "bug", title: "t", body: "b", photoIds });
    expect(result).toMatchObject({ error: { fields: { photoIds: "tooMany" } } });
    expect(await db.select().from(feedbackPosts)).toHaveLength(0);
  });

  it("attaches only the caller's unused photos", async () => {
    const photoId = await uploaded();
    await login(other);
    const stolen = await createFeedbackPostAction({ kind: "bug", title: "t", body: "b", photoIds: [photoId] });
    expect(stolen).toMatchObject({ error: { code: "validation" } });
    expect(await cancelFeedbackPhotoAction({ photoId })).toMatchObject({ error: { code: "not_found" } });
    await login(author);
    const postId = await newPost({ photoIds: [photoId] });
    expect((await getPost(ctxFor(other), postId)).photos.map((photo) => photo.id)).toEqual([photoId]);
    const reused = await createFeedbackReplyAction({ postId, body: "again", photoIds: [photoId] });
    expect(reused).toMatchObject({ error: { code: "validation" } });
  });

  it("shows an inline photo, and saves it as a file with ?download=1", async () => {
    const photoId = await uploaded();
    const disposition = async (query: string) => {
      const response = await photoGet(new Request(`http://localhost/x${query}`), { params: Promise.resolve({ id: photoId }) });
      return new URL(response.headers.get("location") ?? "").searchParams.get("response-content-disposition");
    };
    expect(await disposition("")).toMatch(/^inline/);
    expect(await disposition("?download=1")).toMatch(/^attachment/);
  });

  it("applies the photo limits an admin saves", async () => {
    const ctx: Ctx = { ...ctxFor(admin), systemRole: "admin" };
    const settings = await getImageSettings(ctx);
    const feedback = { ...settings.contexts.feedback, maxFiles: 2, maxImageBytes: 1024 * 1024 };
    await setImageSettings(ctx, { contexts: { ...settings.contexts, feedback } });
    expect(await getPhotoLimits()).toEqual({ maxFiles: 2, maxBytes: 1024 * 1024 });
  });

  it("serves posted photos to signed-in users only, until deleted", async () => {
    const photoId = await uploaded();
    const get = () => photoGet(new Request("http://localhost/x"), { params: Promise.resolve({ id: photoId }) });
    await login(other);
    expect((await get()).status).toBe(404);
    await login(author);
    const postId = await newPost();
    const reply = await createFeedbackReplyAction({ postId, body: "see", photoIds: [photoId] });
    expect(reply.ok).toBe(true);
    await login(other);
    expect((await get()).status).toBe(302);
    state.jar.clear();
    expect((await get()).status).toBe(401);
    await login(author);
    await deleteFeedbackPostAction({ postId });
    expect((await get()).status).toBe(404);
  });

  it("cleans up unfinished, unposted and deleted photos in stages", async () => {
    const posted = await uploaded();
    const postId = await newPost({ photoIds: [posted] });
    const unposted = await uploaded();
    await requestFeedbackPhotoAction({ filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    const later = (days: number) => new Date(Date.now() + days * 86_400_000 + 60_000);

    expect(await runFeedbackPhotoCleanup(new Date())).toEqual({ feedbackPhotos: 0 });
    const key = (await storedPhoto(unposted))?.storageKey ?? "";
    // Day 1: the pending row goes; the unposted photo is only marked.
    expect(await runFeedbackPhotoCleanup(later(1))).toEqual({ feedbackPhotos: 1 });
    expect((await storedPhoto(unposted))?.deletedAt).not.toBeNull();
    expect(await runFeedbackPhotoCleanup(later(3))).toEqual({ feedbackPhotos: 1 });
    expect(await headObject(key)).toBeNull();
    expect((await storedPhoto(posted))?.deletedAt).toBeNull();

    await deleteFeedbackPostAction({ postId });
    expect(await runFeedbackPhotoCleanup(later(3))).toEqual({ feedbackPhotos: 1 });
    expect(await db.select().from(feedbackPhotos)).toHaveLength(0);
  });
});
