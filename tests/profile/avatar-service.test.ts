import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);

const store = vi.hoisted(() => ({
  head: vi.fn(),
  fetchObject: vi.fn(),
  fetchPrefix: vi.fn(),
  deleteObject: vi.fn(),
  presignPut: vi.fn(),
  scan: vi.fn(),
}));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/storage/s3", () => ({
  deleteObject: (...args: unknown[]) => store.deleteObject(...args),
  fetchObject: (...args: unknown[]) => store.fetchObject(...args),
  fetchPrefix: (...args: unknown[]) => store.fetchPrefix(...args),
  headObject: (...args: unknown[]) => store.head(...args),
  presignPut: (...args: unknown[]) => store.presignPut(...args),
}));
vi.mock("@/lib/attachments/virus-scan", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/attachments/virus-scan")>();
  return { ...actual, scanBuffer: (...args: unknown[]) => store.scan(...args) };
});

import { confirmAvatarUpload, readAvatar, removeAvatar, requestAvatarUpload } from "@/lib/profile/avatar-service";

const ctxFor = (userId: string, workspaceIds: string[] = []): Ctx => ({
  userId,
  memberships: new Map(workspaceIds.map((id) => [id, "member" as const])),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

function storedKey(userId: string, extension = "png"): string {
  return `avatars/${userId}/${randomUUID()}.${extension}`;
}

async function setAvatarMeta(metadata: Record<string, unknown>, mimeType = "image/png") {
  store.head.mockResolvedValue({
    contentLength: png.length,
    contentType: mimeType,
    ...metadata,
  });
  store.fetchPrefix.mockResolvedValue(png);
  store.fetchObject.mockResolvedValue(png);
}

beforeEach(async () => {
  await resetTestDb();
  vi.clearAllMocks();
  store.deleteObject.mockResolvedValue(undefined);
  store.presignPut.mockResolvedValue("https://upload.test/put");
  store.scan.mockResolvedValue({ status: "clean" });
});

afterEach(() => {
  delete process.env.VIRUS_SCAN_ENABLED;
});

describe("requestAvatarUpload", () => {
  it("presigns a key under the caller's own prefix", async () => {
    const user = await createUser();
    const result = await requestAvatarUpload(ctxFor(user.id), { mimeType: "image/png", sizeBytes: 123 });
    expect(result.uploadUrl).toBe("https://upload.test/put");
    expect(result.storageKey).toMatch(new RegExp(`^avatars/${user.id}/[0-9a-f-]{36}\\.png$`));
    expect(store.presignPut).toHaveBeenCalledWith(result.storageKey, "image/png", 123, 600);
  });

  it("rejects an unknown type and out-of-range sizes", async () => {
    const user = await createUser();
    await expect(requestAvatarUpload(ctxFor(user.id), { mimeType: "image/svg+xml" as never, sizeBytes: 10 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(requestAvatarUpload(ctxFor(user.id), { mimeType: "image/png", sizeBytes: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(requestAvatarUpload(ctxFor(user.id), { mimeType: "image/png", sizeBytes: 3 * 1024 * 1024 })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});

describe("confirmAvatarUpload", () => {
  it("accepts a clean png and stores its key on the user", async () => {
    const user = await createUser();
    const key = storedKey(user.id);
    await setAvatarMeta({});
    const result = await confirmAvatarUpload(ctxFor(user.id), key);
    expect(result).toEqual({ avatarKey: key, avatarUrl: `/api/users/${user.id}/avatar?v=${key.split("/").at(-1)}` });
    const [row] = await db.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, user.id));
    expect(row?.avatarKey).toBe(key);
  });

  it("is idempotent for a repeated confirm and never deletes the current photo", async () => {
    const user = await createUser();
    const key = storedKey(user.id);
    await db.update(users).set({ avatarKey: key }).where(eq(users.id, user.id));
    store.head.mockResolvedValue({ contentLength: 1, contentType: "text/plain" });
    const result = await confirmAvatarUpload(ctxFor(user.id), key);
    expect(result.avatarKey).toBe(key);
    expect(store.head).not.toHaveBeenCalled();
    expect(store.deleteObject).not.toHaveBeenCalled();
  });

  it("deletes the replaced upload after a successful swap", async () => {
    const user = await createUser();
    const previous = storedKey(user.id);
    const next = storedKey(user.id);
    await db.update(users).set({ avatarKey: previous }).where(eq(users.id, user.id));
    await setAvatarMeta({});
    process.env.VIRUS_SCAN_ENABLED = "1";
    await confirmAvatarUpload(ctxFor(user.id), next);
    expect(store.deleteObject).toHaveBeenCalledWith(previous);
    expect(store.scan).toHaveBeenCalledTimes(1);
  });

  it("rejects a key outside the caller's prefix or with a bad shape", async () => {
    const user = await createUser();
    const other = await createUser();
    await expect(confirmAvatarUpload(ctxFor(user.id), storedKey(other.id))).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmAvatarUpload(ctxFor(user.id), `avatars/${user.id}/not-a-uuid.png`)).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmAvatarUpload(ctxFor(user.id), `avatars/${user.id}/${randomUUID()}.exe`)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a missing object, an oversize object and wrong bytes, deleting what landed", async () => {
    const user = await createUser();
    store.head.mockResolvedValue(null);
    await expect(confirmAvatarUpload(ctxFor(user.id), storedKey(user.id))).rejects.toBeInstanceOf(ValidationError);
    expect(store.deleteObject).not.toHaveBeenCalled();

    vi.clearAllMocks();
    store.deleteObject.mockResolvedValue(undefined);
    await setAvatarMeta({ contentLength: 3 * 1024 * 1024 });
    await expect(confirmAvatarUpload(ctxFor(user.id), storedKey(user.id))).rejects.toBeInstanceOf(ValidationError);
    expect(store.deleteObject).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    store.deleteObject.mockResolvedValue(undefined);
    await setAvatarMeta({}, "image/jpeg");
    await expect(confirmAvatarUpload(ctxFor(user.id), storedKey(user.id))).rejects.toBeInstanceOf(ValidationError);
    expect(store.deleteObject).toHaveBeenCalledTimes(1);
  });

  it("rejects a virus and keeps the current photo", async () => {
    const user = await createUser();
    const current = storedKey(user.id);
    await db.update(users).set({ avatarKey: current }).where(eq(users.id, user.id));
    await setAvatarMeta({});
    store.scan.mockResolvedValueOnce({ status: "infected", detection: "Eicar-Test-File" });
    process.env.VIRUS_SCAN_ENABLED = "1";
    await expect(confirmAvatarUpload(ctxFor(user.id), storedKey(user.id))).rejects.toMatchObject({
      key: "virusDetected",
      values: { name: "Eicar-Test-File" },
    });
    const [row] = await db.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, user.id));
    expect(row?.avatarKey).toBe(current);
    expect(store.deleteObject).toHaveBeenCalledTimes(1);
    expect(store.deleteObject).not.toHaveBeenCalledWith(current);
  });

  it("fails closed on a scanner error by default, but accepts the photo when fail-closed is off", async () => {
    const user = await createUser();
    await setAvatarMeta({});
    store.scan.mockResolvedValue({ status: "error", message: "down" });
    process.env.VIRUS_SCAN_ENABLED = "1";
    const key = storedKey(user.id);
    await expect(confirmAvatarUpload(ctxFor(user.id), key)).rejects.toBeInstanceOf(ValidationError);

    const { instanceSettings } = await import("@/db/schema/settings");
    const { invalidateVirusScanCache } = await import("@/lib/attachments/virus-scan");
    await db.insert(instanceSettings).values({ key: "virus_scan", value: { enabled: true, failClosed: false, timeoutMs: 120000 } });
    invalidateVirusScanCache();
    const accepted = await confirmAvatarUpload(ctxFor(user.id), storedKey(user.id));
    expect(accepted.avatarKey).toBeTruthy();
  });
});

describe("removeAvatar", () => {
  it("clears the key and deletes the old object", async () => {
    const user = await createUser();
    const key = storedKey(user.id);
    await db.update(users).set({ avatarKey: key }).where(eq(users.id, user.id));
    const result = await removeAvatar(ctxFor(user.id));
    expect(result).toEqual({ avatarKey: null, avatarUrl: null });
    const [row] = await db.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, user.id));
    expect(row?.avatarKey).toBeNull();
    expect(store.deleteObject).toHaveBeenCalledWith(key);
  });
});

describe("readAvatar", () => {
  it("serves the caller their own photo and honors If-None-Match", async () => {
    const user = await createUser();
    const key = storedKey(user.id);
    await db.update(users).set({ avatarKey: key }).where(eq(users.id, user.id));
    store.fetchObject.mockResolvedValue(png);
    const [plain, cached] = await Promise.all([
      readAvatar(ctxFor(user.id), user.id),
      readAvatar(ctxFor(user.id), user.id, `"${key.split("/").at(-1)}"`),
    ]);
    expect(plain.contentType).toBe("image/png");
    expect(plain.body).toEqual(png);
    expect(cached.body).toBeNull();
    expect(cached.etag).toBe(plain.etag);
  });

  it("serves a shared-workspace member but not an outsider", async () => {
    const owner = await createUser();
    const member = await createUser();
    const outsider = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await db
      .insert((await import("@/db/schema/workspaces")).memberships)
      .values({ userId: member.id, workspaceId: workspace.id, role: "member" });
    const key = storedKey(owner.id);
    await db.update(users).set({ avatarKey: key }).where(eq(users.id, owner.id));
    store.fetchObject.mockResolvedValue(png);

    const seen = await readAvatar(ctxFor(member.id, [workspace.id]), owner.id);
    expect(seen.contentType).toBe("image/png");
    await expect(readAvatar(ctxFor(outsider.id), owner.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("hides unknown users, deactivated users and users without a photo", async () => {
    const user = await createUser();
    await expect(readAvatar(ctxFor(user.id), randomUUID())).rejects.toBeInstanceOf(NotFoundError);
    await expect(readAvatar(ctxFor(user.id), user.id)).rejects.toBeInstanceOf(NotFoundError);
    const key = storedKey(user.id);
    await db.update(users).set({ avatarKey: key, deactivatedAt: new Date() }).where(eq(users.id, user.id));
    await expect(readAvatar(ctxFor(user.id), user.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
