import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { instanceSettings } from "@/db/schema/settings";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { invalidateImagePolicyCache } from "@/lib/images/policy";
import type { Ctx } from "@/lib/permissions/can";
import { confirmIconUpload, readProjectIcon, requestIconUpload, setProjectIcon } from "@/lib/projects/icon-service";
import { MAX_PROJECT_ICON_BYTES } from "@/lib/projects/icons";
import { ensureBucket, headObject, putObject } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjNAAAAABJRU5ErkJggg==", "base64");

const ctxFor = (userId: string, workspaceId: string, role: "owner" | "member", projectRoles: Ctx["projectRoles"] = new Map()): Ctx => ({
  userId,
  memberships: new Map([[workspaceId, role]]),
  systemRole: "user",
  projectRoles,
  restrictedProjects: new Set(),
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const lead = await createUser({ name: "Lead" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const other = await createWorkspace({ ownerId: outsider.id });
  for (const user of [lead, member]) await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG", leadId: lead.id });
  return {
    workspace,
    project,
    owner: ctxFor(owner.id, workspace.id, "owner"),
    lead: ctxFor(lead.id, workspace.id, "member", new Map([[project.id, "lead"]])),
    member: ctxFor(member.id, workspace.id, "member"),
    outsider: ctxFor(outsider.id, other.id, "owner"),
  };
}

const iconKeyOf = async (id: string) => (await db.select().from(projects).where(eq(projects.id, id)))[0]?.iconKey;

/** Request an upload, then store bytes the way the browser's PUT would. */
async function upload(env: Awaited<ReturnType<typeof setup>>, bytes = PNG, contentType = "image/png") {
  const { storageKey } = await requestIconUpload(env.owner, env.workspace.id, "ENG", { mimeType: "image/png", sizeBytes: PNG.length });
  await putObject(storageKey, bytes, contentType);
  return storageKey;
}

beforeAll(async () => {
  await ensureBucket();
});
beforeEach(async () => {
  await resetTestDb();
});

describe("project icons", () => {
  it("lets the owner and project lead change it, and nobody else", async () => {
    const env = await setup();
    await setProjectIcon(env.owner, env.workspace.id, "ENG", "rocket");
    await setProjectIcon(env.lead, env.workspace.id, "ENG", "bug");
    await expect(setProjectIcon(env.member, env.workspace.id, "ENG", "star")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setProjectIcon(env.outsider, env.workspace.id, "ENG", "star")).rejects.toBeInstanceOf(NotFoundError);
    expect(await iconKeyOf(env.project.id)).toBe("preset:bug");
  });

  it("stores a verified upload, serves it to members and deletes it on removal", async () => {
    const env = await setup();
    const storageKey = await upload(env);
    await confirmIconUpload(env.owner, env.workspace.id, "ENG", storageKey);
    // A repeated confirm is harmless.
    await confirmIconUpload(env.owner, env.workspace.id, "ENG", storageKey);

    const icon = await readProjectIcon(env.member, env.project.id);
    expect(icon.contentType).toBe("image/png");
    expect(icon.body).toEqual(PNG);
    expect((await readProjectIcon(env.member, env.project.id, icon.etag)).body).toBeNull();
    await expect(readProjectIcon(env.outsider, env.project.id)).rejects.toBeInstanceOf(NotFoundError);

    await setProjectIcon(env.owner, env.workspace.id, "ENG", null);
    expect(await headObject(storageKey)).toBeNull();
    await expect(readProjectIcon(env.member, env.project.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes the previous upload when it is replaced", async () => {
    const env = await setup();
    const first = await upload(env);
    await confirmIconUpload(env.owner, env.workspace.id, "ENG", first);
    const second = await upload(env);
    await confirmIconUpload(env.owner, env.workspace.id, "ENG", second);
    expect(await headObject(first)).toBeNull();
    expect(await iconKeyOf(env.project.id)).toBe(second);
  });

  it.each([
    ["non-image bytes", Buffer.from("<svg onload=alert(1)>"), "image/png"],
    ["a mismatched content type", PNG, "text/html"],
    ["an oversized object", Buffer.concat([PNG, Buffer.alloc(MAX_PROJECT_ICON_BYTES)]), "image/png"],
  ])("rejects %s and keeps the previous icon", async (_label, bytes, contentType) => {
    const env = await setup();
    await setProjectIcon(env.owner, env.workspace.id, "ENG", "leaf");
    const storageKey = await upload(env, bytes, contentType);
    await expect(confirmIconUpload(env.owner, env.workspace.id, "ENG", storageKey)).rejects.toBeInstanceOf(ValidationError);
    expect(await headObject(storageKey)).toBeNull();
    expect(await iconKeyOf(env.project.id)).toBe("preset:leaf");
  });

  it("refuses a storage key belonging to another project", async () => {
    const env = await setup();
    const foreign = `icons/${env.workspace.id}/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000.png`;
    await expect(confirmIconUpload(env.owner, env.workspace.id, "ENG", foreign)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("enforces the admin-configured project_icon size limit", async () => {
    const env = await setup();
    await db
      .insert(instanceSettings)
      .values({ key: "image_processing", value: { contexts: { project_icon: { maxFileSizeBytes: 1024 } } } })
      .onConflictDoUpdate({ target: instanceSettings.key, set: { value: { contexts: { project_icon: { maxFileSizeBytes: 1024 } } } } });
    invalidateImagePolicyCache();
    await expect(requestIconUpload(env.owner, env.workspace.id, "ENG", { mimeType: "image/png", sizeBytes: 2048 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const accepted = await requestIconUpload(env.owner, env.workspace.id, "ENG", { mimeType: "image/png", sizeBytes: 512 });
    expect(accepted.storageKey).toContain("icons/");
  });

  it("has no icon to serve for a preset", async () => {
    const env = await setup();
    await setProjectIcon(env.owner, env.workspace.id, "ENG", "rocket");
    await expect(readProjectIcon(env.owner, env.project.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
