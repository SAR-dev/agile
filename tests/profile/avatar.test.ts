import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { type AvatarMime, avatarSrc, MAX_AVATAR_BYTES } from "@/lib/profile/avatar";
import { confirmAvatarUpload, readAvatar, removeAvatar, requestAvatarUpload } from "@/lib/profile/avatar-service";
import { ensureBucket, headObject, putObject } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjNAAAAABJRU5ErkJggg==", "base64");

const ctxFor = (userId: string, memberships: Ctx["memberships"]): Ctx => ({
  userId,
  memberships,
  systemRole: "user",
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

async function setup() {
  const member = await createUser({ name: "Member" });
  const owner = await createUser({ name: "Owner" });
  const outsider = await createUser({ name: "Outsider" });
  const loner = await createUser({ name: "Loner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const other = await createWorkspace({ ownerId: outsider.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  return {
    memberUser: member,
    lonerUser: loner,
    member: ctxFor(member.id, new Map([[workspace.id, "member"]])),
    owner: ctxFor(owner.id, new Map([[workspace.id, "owner"]])),
    outsider: ctxFor(outsider.id, new Map([[other.id, "owner"]])),
    loner: ctxFor(loner.id, new Map()),
  };
}

const avatarKeyOf = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]?.avatarKey;

/** Request an upload, then store bytes the way the browser's PUT would. */
async function upload(env: Awaited<ReturnType<typeof setup>>, bytes = PNG, contentType = "image/png") {
  // Declared size stays plausible; the stored bytes are what confirm re-checks (a browser PUT could lie the same way).
  const { storageKey } = await requestAvatarUpload(env.member, { mimeType: "image/png", sizeBytes: PNG.length });
  await putObject(storageKey, bytes, contentType);
  return storageKey;
}

beforeAll(async () => {
  await ensureBucket();
});
beforeEach(async () => {
  await resetTestDb();
});

describe("avatar helpers", () => {
  it("builds the authenticated avatar URL from a storage key", () => {
    expect(avatarSrc("u1", "avatars/u1/abc.png")).toBe("/api/users/u1/avatar?v=abc.png");
    expect(avatarSrc("u1", null)).toBeNull();
    expect(avatarSrc("u1", "preset:rocket")).toBeNull();
  });
});

describe("profile avatars", () => {
  it("rejects unsupported types and oversized requests before any upload", async () => {
    const env = await setup();
    await expect(requestAvatarUpload(env.member, { mimeType: "image/gif" as AvatarMime, sizeBytes: 10 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(requestAvatarUpload(env.member, { mimeType: "image/png", sizeBytes: MAX_AVATAR_BYTES + 1 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const accepted = await requestAvatarUpload(env.member, { mimeType: "image/webp", sizeBytes: 128 });
    expect(accepted.storageKey).toMatch(new RegExp(`^avatars/${env.memberUser.id}/[0-9a-f-]{36}\\.webp$`));
  });

  it("stores a verified photo, serves it to self and workspace-mates, and deletes it on removal", async () => {
    const env = await setup();
    const storageKey = await upload(env);
    const confirmed = await confirmAvatarUpload(env.member, storageKey);
    expect(confirmed.avatarKey).toBe(storageKey);
    expect(confirmed.avatarUrl).toBe(`/api/users/${env.memberUser.id}/avatar?v=${storageKey.split("/").at(-1)}`);
    await confirmAvatarUpload(env.member, storageKey); // repeated confirm is harmless
    expect(await avatarKeyOf(env.memberUser.id)).toBe(storageKey);

    const own = await readAvatar(env.member, env.memberUser.id);
    expect(own.contentType).toBe("image/png");
    expect(own.body).toEqual(PNG);
    expect((await readAvatar(env.member, env.memberUser.id, own.etag)).body).toBeNull();
    expect((await readAvatar(env.owner, env.memberUser.id)).body).toEqual(PNG);
    await expect(readAvatar(env.outsider, env.memberUser.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(readAvatar(env.loner, env.memberUser.id)).rejects.toBeInstanceOf(NotFoundError);

    await removeAvatar(env.member);
    expect(await avatarKeyOf(env.memberUser.id)).toBeNull();
    expect(await headObject(storageKey)).toBeNull();
    await expect(readAvatar(env.member, env.memberUser.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes the previous photo when it is replaced", async () => {
    const env = await setup();
    const first = await upload(env);
    await confirmAvatarUpload(env.member, first);
    const second = await upload(env);
    await confirmAvatarUpload(env.member, second);
    expect(await headObject(first)).toBeNull();
    expect(await avatarKeyOf(env.memberUser.id)).toBe(second);
  });

  it.each([
    ["non-image bytes", Buffer.from("<svg onload=alert(1)>"), "image/png"],
    ["a mismatched content type", PNG, "text/html"],
    ["an oversized object", Buffer.concat([PNG, Buffer.alloc(MAX_AVATAR_BYTES)]), "image/png"],
  ])("rejects %s and keeps the previous photo", async (_label, bytes, contentType) => {
    const env = await setup();
    const storageKey = await upload(env, bytes, contentType);
    await expect(confirmAvatarUpload(env.member, storageKey)).rejects.toBeInstanceOf(ValidationError);
    expect(await headObject(storageKey)).toBeNull();
    expect(await avatarKeyOf(env.memberUser.id)).toBeNull();
  });

  it("refuses a storage key belonging to another user", async () => {
    const env = await setup();
    const foreign = `avatars/${env.owner.userId}/00000000-0000-0000-0000-000000000000.png`;
    await expect(confirmAvatarUpload(env.member, foreign)).rejects.toBeInstanceOf(NotFoundError);
    expect(await avatarKeyOf(env.memberUser.id)).toBeNull();
  });

  it("has no photo to serve when none was uploaded", async () => {
    const env = await setup();
    await expect(readAvatar(env.member, env.memberUser.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(readAvatar(env.member, "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
  });
});
