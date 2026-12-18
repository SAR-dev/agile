import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { workspaces } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { ensureBucket, headObject, putObject } from "@/lib/storage/s3";
import { confirmWorkspaceIconUpload, readWorkspaceIcon, requestWorkspaceIconUpload, setWorkspaceIcon } from "@/lib/workspaces/icon-service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjNAAAAABJRU5ErkJggg==", "base64");

const ctxFor = (userId: string, workspaceId: string, role: "owner" | "member"): Ctx => ({
  userId,
  memberships: new Map([[workspaceId, role]]),
  systemRole: "user",
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const other = await createWorkspace({ ownerId: outsider.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  return {
    workspace,
    other,
    owner: ctxFor(owner.id, workspace.id, "owner"),
    member: ctxFor(member.id, workspace.id, "member"),
    outsider: ctxFor(outsider.id, other.id, "owner"),
  };
}

const iconKeyOf = async (id: string) => (await db.select().from(workspaces).where(eq(workspaces.id, id)))[0]?.iconKey;

/** Request an upload, then store bytes the way the browser's PUT would. */
async function upload(env: Awaited<ReturnType<typeof setup>>, bytes = PNG, contentType = "image/png") {
  const { storageKey } = await requestWorkspaceIconUpload(env.owner, env.workspace.id, { mimeType: "image/png", sizeBytes: PNG.length });
  await putObject(storageKey, bytes, contentType);
  return storageKey;
}

beforeAll(async () => {
  await ensureBucket();
});
beforeEach(async () => {
  await resetTestDb();
});

describe("workspace icons", () => {
  it("lets only the owner change it", async () => {
    const env = await setup();
    await setWorkspaceIcon(env.owner, env.workspace.id, "rocket");
    await expect(setWorkspaceIcon(env.member, env.workspace.id, "star")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setWorkspaceIcon(env.outsider, env.workspace.id, "star")).rejects.toBeInstanceOf(NotFoundError);
    expect(await iconKeyOf(env.workspace.id)).toBe("preset:rocket");
  });

  it("stores a verified upload, serves it to members and deletes it on removal", async () => {
    const env = await setup();
    const storageKey = await upload(env);
    await confirmWorkspaceIconUpload(env.owner, env.workspace.id, storageKey);
    // A repeated confirm is harmless.
    await confirmWorkspaceIconUpload(env.owner, env.workspace.id, storageKey);

    const icon = await readWorkspaceIcon(env.member, env.workspace.id);
    expect(icon.contentType).toBe("image/png");
    expect(icon.body).toEqual(PNG);
    expect((await readWorkspaceIcon(env.member, env.workspace.id, icon.etag)).body).toBeNull();
    await expect(readWorkspaceIcon(env.outsider, env.workspace.id)).rejects.toBeInstanceOf(NotFoundError);

    await setWorkspaceIcon(env.owner, env.workspace.id, null);
    expect(await headObject(storageKey)).toBeNull();
    await expect(readWorkspaceIcon(env.member, env.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes the previous upload when it is replaced", async () => {
    const env = await setup();
    const first = await upload(env);
    await confirmWorkspaceIconUpload(env.owner, env.workspace.id, first);
    const second = await upload(env);
    await confirmWorkspaceIconUpload(env.owner, env.workspace.id, second);
    expect(await headObject(first)).toBeNull();
    expect(await iconKeyOf(env.workspace.id)).toBe(second);
  });

  it("rejects non-image bytes and keeps the previous icon", async () => {
    const env = await setup();
    await setWorkspaceIcon(env.owner, env.workspace.id, "leaf");
    const storageKey = await upload(env, Buffer.from("<svg onload=alert(1)>"), "image/png");
    await expect(confirmWorkspaceIconUpload(env.owner, env.workspace.id, storageKey)).rejects.toBeInstanceOf(ValidationError);
    expect(await headObject(storageKey)).toBeNull();
    expect(await iconKeyOf(env.workspace.id)).toBe("preset:leaf");
  });

  it("refuses a storage key belonging to another workspace", async () => {
    const env = await setup();
    const foreign = `workspace-icons/${env.other.id}/00000000-0000-0000-0000-000000000000.png`;
    await expect(confirmWorkspaceIconUpload(env.owner, env.workspace.id, foreign)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("has no icon to serve for a preset", async () => {
    const env = await setup();
    await setWorkspaceIcon(env.owner, env.workspace.id, "rocket");
    await expect(readWorkspaceIcon(env.owner, env.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
