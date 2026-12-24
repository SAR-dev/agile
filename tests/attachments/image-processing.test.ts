import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmUploadAction, requestUploadAction } from "@/app/actions/attachments";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { instanceSettings } from "@/db/schema/settings";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { contextImagePolicySchema, IMAGE_PROCESSING_KEY, invalidateImagePolicyCache } from "@/lib/images/policy";
import { ensureBucket } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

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

async function pngPhoto(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 128, g: 128, b: 128, alpha: 1 },
      noise: { type: "gaussian", mean: 128, sigma: 50 },
    },
  })
    .png()
    .toBuffer();
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
  return { owner, member, workspaceId: workspace.id, ticketId: ticket.id };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function setPolicy(context: "ticket" | "comment" | "wiki" | "project_icon", policy: Record<string, unknown>) {
  const parsed = contextImagePolicySchema.parse(policy);
  await db
    .insert(instanceSettings)
    .values({ key: IMAGE_PROCESSING_KEY, value: { contexts: { [context]: parsed } } })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value: { contexts: { [context]: parsed } } } });
  invalidateImagePolicyCache();
}

/** Request, PUT real bytes to the presigned URL, then confirm. */
async function uploadAndConfirm(
  user: { id: string },
  ticketId: string,
  filename: string,
  bytes: Buffer,
  mimeType: string,
  context?: string,
) {
  await login(user);
  const requested = await requestUploadAction({ ticketId, filename, sizeBytes: bytes.length, mimeType, context });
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

const GIF_1x1 = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

beforeAll(async () => {
  await ensureBucket();
});

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
  await db.delete(instanceSettings);
  invalidateImagePolicyCache();
});

describe("confirmUpload image processing", () => {
  it("stores the original unchanged while the policy is off", async () => {
    const s = await setup();
    const bytes = await pngPhoto(48, 48);
    const view = await uploadAndConfirm(s.owner, s.ticketId, "shot.png", bytes, "image/png", "ticket");
    expect(view.mimeType).toBe("image/png");
    expect(view.sizeBytes).toBe(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.uploadContext).toBe("ticket");
    expect(row?.originalSizeBytes).toBe(bytes.length);
  });

  it("applies the ticket policy at confirm: smaller WebP, original size recorded, quota on final size", async () => {
    const s = await setup();
    await setPolicy("ticket", {
      runAt: "server",
      preset: "custom",
      format: "webp",
      quality: 50,
      maxLongEdge: 16,
      stripMetadata: true,
      pngMode: "convert",
    });
    const bytes = await pngPhoto(240, 240);
    const view = await uploadAndConfirm(s.owner, s.ticketId, "big.png", bytes, "image/png", "ticket");
    expect(view.mimeType).toBe("image/webp");
    expect(view.name).toBe("big.webp");
    expect(view.sizeBytes).toBeLessThan(bytes.length);
    const [row] = await db.select().from(attachments);
    expect(row?.originalSizeBytes).toBe(bytes.length);
    expect(row?.sizeBytes).toBe(view.sizeBytes);
  });

  it("applies the comment policy separately from the ticket policy", async () => {
    const s = await setup();
    await setPolicy("comment", { runAt: "server", preset: "balanced" });
    const bytes = await pngPhoto(800, 400);
    const view = await uploadAndConfirm(s.member, s.ticketId, "paste.png", bytes, "image/png", "comment");
    // Balanced preserves PNG but caps the long edge at 1920 (no-op here), so
    // the stored context is the assertion that matters plus a sane size.
    const [row] = await db.select().from(attachments);
    expect(row?.uploadContext).toBe("comment");
    expect(row?.originalSizeBytes).toBe(bytes.length);
    expect(view.sizeBytes).toBeLessThanOrEqual(bytes.length);
  });

  it("rejects a context that does not fit the parent", async () => {
    const s = await setup();
    await login(s.owner);
    const result = await requestUploadAction({
      ticketId: s.ticketId,
      filename: "a.png",
      sizeBytes: 10,
      mimeType: "image/png",
      context: "wiki",
    });
    expect(result.ok).toBe(false);
    const rows = await db.select().from(attachments);
    expect(rows).toHaveLength(0);
  });

  it("never processes GIF uploads", async () => {
    const s = await setup();
    await setPolicy("ticket", { runAt: "server", preset: "aggressive" });
    const view = await uploadAndConfirm(s.owner, s.ticketId, "anim.gif", GIF_1x1, "image/gif", "ticket");
    expect(view.mimeType).toBe("image/gif");
    expect(view.sizeBytes).toBe(GIF_1x1.length);
  });
});
