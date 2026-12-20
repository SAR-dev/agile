import * as net from "node:net";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmUploadAction, deleteAttachmentAction, linkCommentAttachmentsAction, requestUploadAction } from "@/app/actions/attachments";
import { createCommentAction } from "@/app/actions/comments";
import { GET as downloadGet } from "@/app/api/attachments/[id]/download/route";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { comments } from "@/db/schema/comments";
import { issueEvents, issues } from "@/db/schema/issues";
import { projectMembers } from "@/db/schema/projects";
import { instanceSettings } from "@/db/schema/settings";
import { listForComments, listForPage, listForWorkspace, listForIssue as listIssueAttachments } from "@/lib/attachments/list";
import { invalidateVirusScanCache } from "@/lib/attachments/virus-scan";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { listForIssue } from "@/lib/comments/read-model";
import { invalidateImagePolicyCache } from "@/lib/images/policy";
import { archiveMeeting, createMeeting, getMeeting, listMeetings } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { BUCKET, ensureBucket } from "@/lib/storage/s3";
import { formatIssueKey } from "@/lib/utils";
import { createPage } from "@/lib/wiki/pages";
import { createSpace, setSpaceMember } from "@/lib/wiki/spaces";
import { createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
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

const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const ELF_BYTES = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, ...Array(20).fill(0)]);

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}
function logout() {
  state.jar.delete(SESSION_COOKIE);
}

type Setup = {
  owner: { id: string };
  member: { id: string };
  outsider: { id: string };
  workspaceId: string;
  issueId: string;
  otherIssueId: string;
  issueKey: string;
  ctx: (user: { id: string }, role: "owner" | "member", workspaceId?: string) => Ctx;
};

async function setup(): Promise<Setup> {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const issue = await createIssue({ projectId: project.id, reporterId: owner.id });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "OPS" });
  const otherIssue = await createIssue({ projectId: otherProject.id, reporterId: outsider.id });
  const ctx = (user: { id: string }, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    outsider,
    workspaceId: workspace.id,
    issueId: issue.id,
    otherIssueId: otherIssue.id,
    issueKey: formatIssueKey(project.key, issue.number),
    ctx,
  };
}

/** Create a space and a page in the workspace; returns the page id. */
async function withPage(s: Setup): Promise<string> {
  const ownerCtx = s.ctx(s.owner, "owner");
  await createSpace(ownerCtx, s.workspaceId, { key: "DOC", name: "Docs" });
  const page = await createPage(ownerCtx, s.workspaceId, "DOC", { title: "Home" });
  return page.id;
}

/** Request an upload and PUT the bytes to the presigned URL. */
async function uploadBytes(user: { id: string }, issueId: string, filename: string, bytes: Buffer, mimeType = "application/octet-stream") {
  await login(user);
  const result = await requestUploadAction({ issueId, filename, sizeBytes: bytes.length, mimeType });
  if (!result.ok) throw new Error(`requestUpload failed: ${JSON.stringify(result)}`);
  const put = await fetch(result.data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": result.data.contentType },
    body: new Uint8Array(bytes),
  });
  expect(put.status).toBe(200);
  return result.data;
}

/**
 * The full two-phase upload a real client performs: request, PUT, then confirm.
 * `uploadBytes` alone leaves the row `pending`, which is a different state on purpose.
 */
async function uploadReadyBytes(
  user: { id: string },
  issueId: string,
  filename: string,
  bytes: Buffer,
  mimeType = "application/octet-stream",
) {
  const requested = await uploadBytes(user, issueId, filename, bytes, mimeType);
  const confirmed = await confirmUploadAction({ attachmentId: requested.attachmentId });
  if (!confirmed.ok) throw new Error(`confirmUpload failed: ${JSON.stringify(confirmed)}`);
  return confirmed.data;
}

beforeAll(async () => {
  await ensureBucket();
});

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("requestUploadAction", () => {
  it("rejects unauthenticated callers", async () => {
    const { issueId } = await setup();
    logout();
    const result = await requestUploadAction({ issueId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unauthorized");
  });

  it("hides other workspaces as not found and writes nothing", async () => {
    const s = await setup();
    await login(s.outsider);
    const result = await requestUploadAction({ issueId: s.issueId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
    const rows = await db.select({ id: attachments.id }).from(attachments);
    expect(rows).toHaveLength(0);
  });

  it("lets a member request an upload and creates a pending row", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "chart.png", PNG_1x1, "image/png");
    const rows = await db.select().from(attachments);
    const row = rows.find((r) => r.id === request.attachmentId);
    expect(row).toBeDefined();
    expect(row?.status).toBe("pending");
    expect(row?.issueId).toBe(s.issueId);
    expect(request.uploadUrl).toContain(BUCKET);
  });

  it("rejects blocked executable extensions", async () => {
    const s = await setup();
    await login(s.member);
    const result = await requestUploadAction({
      issueId: s.issueId,
      filename: "tool.exe",
      sizeBytes: 10,
      mimeType: "application/x-dosexec",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
    const rows = await db.select({ id: attachments.id }).from(attachments);
    expect(rows).toHaveLength(0);
  });

  it("rejects files above the 25 MB limit", async () => {
    const s = await setup();
    await login(s.member);
    const result = await requestUploadAction({
      issueId: s.issueId,
      filename: "big.bin",
      sizeBytes: 26 * 1024 * 1024,
      mimeType: "application/octet-stream",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
  });

  it("enforces the workspace storage quota", async () => {
    const s = await setup();
    // The schema caps each row at the 25 MB file limit, so simulate a full
    // quota with many capped rows (205 × 25 MB > 5 GB).
    const rows = Array.from({ length: 205 }, (_, i) => ({
      workspaceId: s.workspaceId,
      uploaderId: s.owner.id,
      issueId: s.issueId,
      filename: `big-${i}.bin`,
      mimeType: "application/octet-stream",
      sizeBytes: 25 * 1024 * 1024,
      storageKey: `${s.workspaceId}/preexisting/${s.issueId}/big-${i}.bin`,
      status: "ready" as const,
    }));
    await db.insert(attachments).values(rows);
    await login(s.member);
    const result = await requestUploadAction({ issueId: s.issueId, filename: "a.png", sizeBytes: 100, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/quota/i);
  });

  it("requires exactly one of issueId or pageId", async () => {
    const s = await setup();
    const page = await withPage(s);
    await login(s.member);
    const both = await requestUploadAction({
      issueId: s.issueId,
      pageId: page,
      filename: "a.png",
      sizeBytes: 10,
      mimeType: "image/png",
    });
    expect(both.ok).toBe(false);
    if (!both.ok) expect(both.error.code).toBe("validation");
    const neither = await requestUploadAction({ filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(neither.ok).toBe(false);
    if (!neither.ok) expect(neither.error.code).toBe("validation");
  });
});

describe("confirmUploadAction", () => {
  it("confirms a real upload, sniffs the MIME type and logs an event", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "chart.png", PNG_1x1, "image/png");
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.mimeType).toBe("image/png");
      expect(result.data.sizeBytes).toBe(PNG_1x1.length);
      expect(result.data.kind).toBe("image");
    }
    const events = await db.select().from(issueEvents);
    expect(events.some((e) => e.type === "attachment_added")).toBe(true);
  });

  it("falls back to the extension MIME for un-sniffable text files", async () => {
    const s = await setup();
    const bytes = Buffer.from("hello world");
    const request = await uploadBytes(s.member, s.issueId, "notes.txt", bytes, "text/x-custom");
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.mimeType).toBe("text/plain");
  });

  it("fails when the bytes were never uploaded", async () => {
    const s = await setup();
    // Request an upload but skip the PUT, so the object never arrives.
    await login(s.member);
    const notConfirmed = await requestUploadAction({
      issueId: s.issueId,
      filename: "never.png",
      sizeBytes: PNG_1x1.length,
      mimeType: "image/png",
    });
    expect(notConfirmed.ok).toBe(true);
    if (!notConfirmed.ok) return;
    const result = await confirmUploadAction({ attachmentId: notConfirmed.data.attachmentId });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
  });

  it("rejects executable bytes disguised with a text extension", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "notes.txt", ELF_BYTES, "text/plain");
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
    const rows = await db.select({ id: attachments.id }).from(attachments);
    expect(rows).toHaveLength(0);
  });

  it("lets only the uploader confirm their upload", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "a.png", PNG_1x1, "image/png");
    await login(s.owner);
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("hides other workspaces as not found", async () => {
    const s = await setup();
    // The outsider owns the other workspace, so they can upload there.
    const request = await uploadBytes(s.outsider, s.otherIssueId, "a.png", PNG_1x1, "image/png");
    await login(s.member);
    const hidden = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(hidden.ok).toBe(false);
    if (!hidden.ok) expect(hidden.error.code).toBe("not_found");
  });
});

describe("download route", () => {
  async function readyAttachment(user: { id: string }, issueId: string) {
    const request = await uploadBytes(user, issueId, "chart.png", PNG_1x1, "image/png");
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    if (!result.ok) throw new Error("confirm failed");
    return result.data;
  }

  it("rejects unauthenticated downloads", async () => {
    await setup();
    logout();
    const response = await downloadGet(new Request("http://localhost/api/attachments/any-id/download"), {
      params: Promise.resolve({ id: "any-id" }),
    });
    expect(response.status).toBe(401);
  });

  it("returns 404 for attachments in other workspaces", async () => {
    const s = await setup();
    const attachment = await readyAttachment(s.owner, s.issueId);
    await login(s.outsider);
    const response = await downloadGet(new Request("http://localhost/api/attachments/x/download"), {
      params: Promise.resolve({ id: attachment.id }),
    });
    expect(response.status).toBe(404);
  });

  it("redirects a workspace member to a short-lived signed URL", async () => {
    const s = await setup();
    const attachment = await readyAttachment(s.owner, s.issueId);
    await login(s.member);
    const response = await downloadGet(new Request("http://localhost/api/attachments/x/download"), {
      params: Promise.resolve({ id: attachment.id }),
    });
    expect(response.status).toBe(302);
    const location = response.headers.get("location");
    expect(location).toContain(BUCKET);
    expect(location).toContain("X-Amz-Signature");
  });
});

describe("deleteAttachmentAction", () => {
  async function readyAttachment(user: { id: string }, issueId: string) {
    const request = await uploadBytes(user, issueId, "chart.png", PNG_1x1, "image/png");
    const result = await confirmUploadAction({ attachmentId: request.attachmentId });
    if (!result.ok) throw new Error("confirm failed");
    return result.data;
  }

  it("lets the uploader delete their attachment", async () => {
    const s = await setup();
    const attachment = await readyAttachment(s.member, s.issueId);
    await login(s.member);
    const result = await deleteAttachmentAction({ attachmentId: attachment.id });
    expect(result.ok).toBe(true);
    const rows = await db.select().from(attachments);
    const row = rows.find((r) => r.id === attachment.id);
    expect(row?.deletedAt).not.toBeNull();
  });

  it("blocks a member from deleting someone else's attachment", async () => {
    const s = await setup();
    const attachment = await readyAttachment(s.owner, s.issueId);
    await login(s.member);
    const result = await deleteAttachmentAction({ attachmentId: attachment.id });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("lets an owner delete any attachment in the workspace", async () => {
    const s = await setup();
    const attachment = await readyAttachment(s.member, s.issueId);
    await login(s.owner);
    const result = await deleteAttachmentAction({ attachmentId: attachment.id });
    expect(result.ok).toBe(true);
  });
});

describe("linkCommentAttachmentsAction", () => {
  it("links issue-scoped uploads to a comment", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "chart.png", PNG_1x1, "image/png");
    const confirmed = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(confirmed.ok).toBe(true);
    // Only the comment's author may attach files to it, so the member owns this one.
    const [comment] = await db
      .insert(comments)
      .values({ issueId: s.issueId, authorId: s.member.id, bodyJson: { type: "doc", content: [] }, bodyText: "look at this" })
      .returning();
    await login(s.member);
    const result = await linkCommentAttachmentsAction({ commentId: comment.id, attachmentIds: [request.attachmentId] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.linked).toBe(1);
    const rows = await db.select().from(attachments);
    const row = rows.find((r) => r.id === request.attachmentId);
    expect(row?.commentId).toBe(comment.id);
    // The single-parent constraint moves it off the issue scope.
    expect(row?.issueId).toBeNull();
  });

  it("rejects links to comments in other workspaces", async () => {
    const s = await setup();
    const request = await uploadBytes(s.member, s.issueId, "chart.png", PNG_1x1, "image/png");
    const otherWorkspace = await createWorkspace({ ownerId: s.outsider.id });
    const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "OPS" });
    const otherIssue = await createIssue({ projectId: otherProject.id, reporterId: s.outsider.id });
    const [comment] = await db
      .insert(comments)
      .values({ issueId: otherIssue.id, authorId: s.outsider.id, bodyJson: { type: "doc", content: [] }, bodyText: "x" })
      .returning();
    await login(s.member);
    const result = await linkCommentAttachmentsAction({ commentId: comment.id, attachmentIds: [request.attachmentId] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
  });
});

describe("per-context upload limits", () => {
  async function setUploadLimits(contexts: Record<string, unknown>) {
    await db
      .insert(instanceSettings)
      .values({ key: "image_processing", value: { contexts } })
      .onConflictDoUpdate({ target: instanceSettings.key, set: { value: { contexts } } });
    invalidateImagePolicyCache();
  }

  it("rejects issue uploads over the configured size at request time", async () => {
    const s = await setup();
    await setUploadLimits({ issue: { maxFileSizeBytes: 2048 } });
    await login(s.member);
    const tooBig = await requestUploadAction({ issueId: s.issueId, filename: "big.png", sizeBytes: 4096, mimeType: "image/png" });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) {
      expect(tooBig.error.code).toBe("validation");
      expect(tooBig.error.fields).toHaveProperty("sizeBytes");
    }
    const fits = await requestUploadAction({ issueId: s.issueId, filename: "ok.png", sizeBytes: 1024, mimeType: "image/png" });
    expect(fits.ok).toBe(true);
  });

  it("caps issue-context files per issue, counting pending rows", async () => {
    const s = await setup();
    await setUploadLimits({ issue: { maxFiles: 1 } });
    await uploadBytes(s.member, s.issueId, "one.png", PNG_1x1, "image/png");
    await login(s.member);
    const second = await requestUploadAction({ issueId: s.issueId, filename: "two.png", sizeBytes: 10, mimeType: "image/png" });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.fields).toHaveProperty("files");
  });

  it("caps wiki files per page", async () => {
    const s = await setup();
    const pageId = await withPage(s);
    await setUploadLimits({ wiki: { maxFiles: 1 } });
    await login(s.member);
    const first = await requestUploadAction({ pageId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(first.ok).toBe(true);
    const second = await requestUploadAction({ pageId, filename: "b.png", sizeBytes: 10, mimeType: "image/png" });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.fields).toHaveProperty("files");
  });

  it("re-checks the real size at confirm and deletes oversized objects", async () => {
    const s = await setup();
    await setUploadLimits({ issue: { maxFileSizeBytes: 16384 } });
    await login(s.member);
    const requested = await requestUploadAction({ issueId: s.issueId, filename: "sneaky.png", sizeBytes: 9000, mimeType: "image/png" });
    expect(requested.ok).toBe(true);
    if (!requested.ok) return;
    const put = await fetch(requested.data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body: new Uint8Array(9000),
    });
    expect(put.status).toBe(200);
    // The limit drops between request and confirm: the stored object is re-checked.
    await setUploadLimits({ issue: { maxFileSizeBytes: 8192 } });
    const confirmed = await confirmUploadAction({ attachmentId: requested.data.attachmentId });
    expect(confirmed.ok).toBe(false);
    if (!confirmed.ok) expect(confirmed.error.fields).toHaveProperty("sizeBytes");
    const rows = await db.select().from(attachments);
    expect(rows).toHaveLength(0);
  });

  it("caps files linked to a single comment", async () => {
    const s = await setup();
    await setUploadLimits({ comment: { maxFiles: 1 } });
    const first = await uploadReadyBytes(s.member, s.issueId, "a.png", PNG_1x1, "image/png");
    const second = await uploadReadyBytes(s.member, s.issueId, "b.png", PNG_1x1, "image/png");
    const [comment] = await db
      .insert(comments)
      .values({ issueId: s.issueId, authorId: s.member.id, bodyJson: { type: "doc", content: [] }, bodyText: "look" })
      .returning();
    await login(s.member);
    const both = await linkCommentAttachmentsAction({ commentId: comment.id, attachmentIds: [first.id, second.id] });
    expect(both.ok).toBe(false);
    if (!both.ok) expect(both.error.fields).toHaveProperty("files");
    const one = await linkCommentAttachmentsAction({ commentId: comment.id, attachmentIds: [first.id] });
    expect(one.ok).toBe(true);
  });
});

describe("virus scanning at confirm", () => {
  let server: net.Server;
  let port = 0;

  beforeAll(async () => {
    server = net.createServer((socket) => {
      let buffer = Buffer.alloc(0);
      let payload = Buffer.alloc(0);
      let instream = false;
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (!instream) {
          const at = buffer.indexOf("INSTREAM");
          if (at < 0) return;
          instream = true;
          buffer = buffer.subarray(at + "INSTREAM".length + 1);
        }
        for (;;) {
          if (buffer.length < 4) break;
          const len = buffer.readUInt32BE(0);
          if (len === 0) {
            socket.end(payload.includes("EVIL") ? "stream: Win32.Evil.Gen-1 FOUND\0" : "stream: OK\0");
            return;
          }
          if (buffer.length < 4 + len) break;
          payload = Buffer.concat([payload, buffer.subarray(4, 4 + len)]);
          buffer = buffer.subarray(4 + len);
        }
      });
      socket.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    port = typeof address === "object" && address ? address.port : 0;
    vi.stubEnv("VIRUS_SCAN_HOST", "127.0.0.1");
    vi.stubEnv("VIRUS_SCAN_PORT", String(port));
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function enableScan(failClosed: boolean) {
    await db
      .insert(instanceSettings)
      .values({ key: "virus_scan", value: { enabled: true, failClosed, timeoutMs: 5000 } })
      .onConflictDoUpdate({
        target: instanceSettings.key,
        set: { value: { enabled: true, failClosed, timeoutMs: 5000 } },
      });
    invalidateVirusScanCache();
  }

  it("confirms clean files when scanning is enabled", async () => {
    const s = await setup();
    await enableScan(true);
    const confirmed = await uploadReadyBytes(s.member, s.issueId, "clean.png", PNG_1x1, "image/png");
    expect(confirmed.id).toBeTruthy();
  });

  it("rejects and deletes infected files at confirm", async () => {
    const s = await setup();
    await enableScan(true);
    const requested = await uploadBytes(s.member, s.issueId, "evil.png", Buffer.concat([PNG_1x1, Buffer.from("EVIL")]), "image/png");
    await login(s.member);
    const confirmed = await confirmUploadAction({ attachmentId: requested.attachmentId });
    expect(confirmed.ok).toBe(false);
    if (!confirmed.ok) {
      expect(confirmed.error.code).toBe("validation");
      expect(confirmed.error.fields).toHaveProperty("file");
    }
    expect(await db.select().from(attachments)).toHaveLength(0);
  });

  it("refuses uploads when the scanner is down and fail-closed is on", async () => {
    const s = await setup();
    await enableScan(true);
    vi.stubEnv("VIRUS_SCAN_PORT", "1");
    const requested = await uploadBytes(s.member, s.issueId, "clean.png", PNG_1x1, "image/png");
    await login(s.member);
    const confirmed = await confirmUploadAction({ attachmentId: requested.attachmentId });
    expect(confirmed.ok).toBe(false);
    if (!confirmed.ok) expect(confirmed.error.fields).toHaveProperty("file");
    vi.stubEnv("VIRUS_SCAN_PORT", String(port));
    expect(await db.select().from(attachments)).toHaveLength(0);
  });

  it("allows uploads when the scanner is down and fail-closed is off", async () => {
    const s = await setup();
    await enableScan(false);
    vi.stubEnv("VIRUS_SCAN_PORT", "1");
    const confirmed = await uploadReadyBytes(s.member, s.issueId, "clean.png", PNG_1x1, "image/png");
    expect(confirmed.id).toBeTruthy();
    vi.stubEnv("VIRUS_SCAN_PORT", String(port));
  });
});

describe("page uploads", () => {
  async function uploadPageBytes(user: { id: string }, pageId: string, filename: string, bytes: Buffer, mimeType = "image/png") {
    await login(user);
    const result = await requestUploadAction({ pageId, filename, sizeBytes: bytes.length, mimeType });
    if (!result.ok) throw new Error(`requestUpload failed: ${JSON.stringify(result)}`);
    const put = await fetch(result.data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": result.data.contentType },
      body: new Uint8Array(bytes),
    });
    expect(put.status).toBe(200);
    return result.data;
  }

  it("lets a space editor upload, confirm, and list on the page", async () => {
    const s = await setup();
    const pageId = await withPage(s);
    const request = await uploadPageBytes(s.member, pageId, "chart.png", PNG_1x1);
    const confirmed = await confirmUploadAction({ attachmentId: request.attachmentId });
    expect(confirmed.ok).toBe(true);
    const rows = await db.select().from(attachments);
    const row = rows.find((r) => r.id === request.attachmentId);
    expect(row?.pageId).toBe(pageId);
    expect(row?.issueId).toBeNull();
    const listed = await listForPage(s.ctx(s.member, "member"), pageId);
    expect(listed).toHaveLength(1);
    expect(listed[0].name).toBe("chart.png");
    expect(listed[0].uploadedBy.name).toBe("Member");
  });

  it("lets viewers list a page but not upload to it", async () => {
    const s = await setup();
    const pageId = await withPage(s);
    const viewer = await createUser({ name: "Viewer" });
    await createMembership({ workspaceId: s.workspaceId, userId: viewer.id, role: "member" });
    await setSpaceMember(s.ctx(s.owner, "owner"), s.workspaceId, "DOC", viewer.id, "view");
    await login(viewer);
    const result = await requestUploadAction({ pageId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
    const listed = await listForPage(s.ctx(viewer, "member"), pageId);
    expect(listed).toHaveLength(0);
  });

  it("hides other workspaces' pages as not found and writes nothing", async () => {
    const s = await setup();
    const pageId = await withPage(s);
    await login(s.outsider);
    const result = await requestUploadAction({ pageId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
    const rows = await db.select({ id: attachments.id }).from(attachments);
    expect(rows).toHaveLength(0);
  });
});

describe("listForWorkspace: storage settings", () => {
  it("lists ready files with their issue key or space key and totals the size", async () => {
    const s = await setup();
    const pageId = await withPage(s);
    await db.insert(attachments).values([
      {
        workspaceId: s.workspaceId,
        uploaderId: s.owner.id,
        issueId: s.issueId,
        filename: "shot.png",
        mimeType: "image/png",
        sizeBytes: 1200,
        storageKey: `${s.workspaceId}/a/shot.png`,
        status: "ready" as const,
      },
      {
        workspaceId: s.workspaceId,
        uploaderId: s.owner.id,
        pageId: pageId,
        filename: "notes.pdf",
        mimeType: "application/pdf",
        sizeBytes: 3400,
        storageKey: `${s.workspaceId}/b/notes.pdf`,
        status: "ready" as const,
      },
      {
        workspaceId: s.workspaceId,
        uploaderId: s.owner.id,
        issueId: s.issueId,
        filename: "still-pending.png",
        mimeType: "image/png",
        sizeBytes: 999,
        storageKey: `${s.workspaceId}/c/pending.png`,
        status: "pending" as const,
      },
    ]);

    const { files, totalBytes } = await listForWorkspace(s.ctx(s.owner, "owner"), s.workspaceId);
    expect(totalBytes).toBe(4600);
    expect(files.map((file) => file.name).sort()).toEqual(["notes.pdf", "shot.png"]);

    const issueFile = files.find((file) => file.name === "shot.png");
    expect(issueFile).toMatchObject({ kind: "image" });
    expect(issueFile?.attachedTo).toMatch(/^ENG-\d+$/);

    const pageFile = files.find((file) => file.name === "notes.pdf");
    expect(pageFile).toMatchObject({ kind: "document", attachedTo: "DOC" });
    expect(pageFile?.uploader).toEqual({ id: s.owner.id, name: "Owner" });
  });

  it("refuses a caller with no membership", async () => {
    const s = await setup();
    const stranger: Ctx = { userId: s.outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    await expect(listForWorkspace(stranger, s.workspaceId)).rejects.toThrow("Not found");
  });
});

describe("comment attachments (P0-3)", () => {
  it("shows a file linked to a comment on that comment, not on the issue", async () => {
    const s = await setup();
    await login(s.owner);
    const upload = await uploadReadyBytes(s.owner, s.issueId, "shot.png", PNG_1x1, "image/png");
    const comment = await createCommentAction({ workspaceId: s.workspaceId, key: s.issueKey, body: "See the attached shot" });
    expect(comment.ok).toBe(true);
    if (!comment.ok) return;

    const linked = await linkCommentAttachmentsAction({ commentId: comment.data.id, attachmentIds: [upload.id] });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.data.linked).toBe(1);

    // The issue-level list still only carries files parented to the issue.
    const issueFiles = await listIssueAttachments(s.ctx(s.owner, "owner"), s.issueId);
    expect(issueFiles.map((file) => file.name)).not.toContain("shot.png");

    // …and the thread now shows them.
    const thread = await listForIssue(s.ctx(s.owner, "owner"), s.workspaceId, s.issueKey);
    expect(thread).toHaveLength(1);
    expect(thread[0]?.attachments?.map((file) => file.name)).toEqual(["shot.png"]);
    expect(thread[0]?.attachments?.[0]?.downloadUrl).toContain("/api/attachments/");

    const grouped = await listForComments(s.ctx(s.owner, "owner"), s.workspaceId, [comment.data.id]);
    expect(grouped.get(comment.data.id)?.[0]?.name).toBe("shot.png");
  });

  it("refuses to attach a file the caller did not upload, or to someone else's comment", async () => {
    const s = await setup();
    await login(s.member);
    const theirs = await uploadReadyBytes(s.member, s.issueId, "mine.png", PNG_1x1, "image/png");
    await login(s.owner);
    const theirs2 = await uploadReadyBytes(s.owner, s.issueId, "theirs.png", PNG_1x1, "image/png");

    const ownerComment = await createCommentAction({ workspaceId: s.workspaceId, key: s.issueKey, body: "owner comment" });
    expect(ownerComment.ok).toBe(true);
    if (!ownerComment.ok) return;

    // The member may comment, but may not attach the owner's file to their own comment.
    await login(s.member);
    const memberComment = await createCommentAction({ workspaceId: s.workspaceId, key: s.issueKey, body: "member comment" });
    expect(memberComment.ok).toBe(true);
    if (!memberComment.ok) return;

    const steal = await linkCommentAttachmentsAction({
      commentId: memberComment.data.id,
      attachmentIds: [theirs2.id],
    });
    expect(steal.ok).toBe(false);

    // …and may not attach anything to somebody else's comment.
    const hijack = await linkCommentAttachmentsAction({ commentId: ownerComment.data.id, attachmentIds: [theirs.id] });
    expect(hijack.ok).toBe(false);

    // Files stay exactly where they were.
    const issueFiles = await listIssueAttachments(s.ctx(s.owner, "owner"), s.issueId);
    expect(issueFiles.map((file) => file.name).sort()).toEqual(["mine.png", "theirs.png"]);
  });

  it("ignores a file that never finished uploading", async () => {
    const s = await setup();
    await login(s.owner);
    const pending = await requestUploadAction({
      issueId: s.issueId,
      filename: "pending.png",
      sizeBytes: 64,
      mimeType: "image/png",
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok) return;
    const comment = await createCommentAction({ workspaceId: s.workspaceId, key: s.issueKey, body: "half uploaded" });
    expect(comment.ok).toBe(true);
    if (!comment.ok) return;

    const linked = await linkCommentAttachmentsAction({
      commentId: comment.data.id,
      attachmentIds: [pending.data.attachmentId],
    });
    expect(linked.ok).toBe(false);
  });
});

describe("restricted project uploads", () => {
  it("rejects upload requests from members not listed on the project", async () => {
    const s = await setup();
    const [issue] = await db.select({ projectId: issues.projectId }).from(issues).where(eq(issues.id, s.issueId));
    if (!issue) throw new Error("missing issue");
    // Restrict the project to the owner only.
    await db.insert(projectMembers).values({ projectId: issue.projectId, userId: s.owner.id, role: "lead" });

    await login(s.member);
    const denied = await requestUploadAction({ issueId: s.issueId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(denied.ok).toBe(false);

    await login(s.owner);
    const allowed = await requestUploadAction({ issueId: s.issueId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(allowed.ok).toBe(true);
  });
});

describe("quota re-check on confirm", () => {
  it("rejects when the quota filled up between request and confirm", async () => {
    const s = await setup();
    const { workspaces } = await import("@/db/schema/workspaces");
    await db.update(workspaces).set({ attachmentQuotaBytes: 50 }).where(eq(workspaces.id, s.workspaceId));

    await login(s.owner);
    const requested = await requestUploadAction({ issueId: s.issueId, filename: "a.txt", sizeBytes: 10, mimeType: "text/plain" });
    expect(requested.ok).toBe(true);
    if (!requested.ok) return;
    const put = await fetch(requested.data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": requested.data.contentType },
      body: new Uint8Array(Buffer.alloc(10)),
    });
    expect(put.status).toBe(200);

    // Another upload lands first and leaves only 5 bytes of quota.
    await db.insert(attachments).values({
      workspaceId: s.workspaceId,
      uploaderId: s.owner.id,
      issueId: s.issueId,
      filename: "filler.bin",
      mimeType: "application/octet-stream",
      sizeBytes: 45,
      storageKey: `${s.workspaceId}/filler.bin`,
      status: "ready",
    });

    const confirmed = await confirmUploadAction({ attachmentId: requested.data.attachmentId });
    expect(confirmed.ok).toBe(false);
    if (!confirmed.ok) expect(confirmed.error.message).toMatch(/quota/i);
    const rows = await db.select().from(attachments).where(eq(attachments.id, requested.data.attachmentId));
    expect(rows).toHaveLength(0);
  });
});

describe("image thumbnails", () => {
  it("generates a downsized webp variant and serves it for ?thumb=1", async () => {
    const s = await setup();
    const sharp = (await import("sharp")).default;
    const bigPng = await sharp({
      create: { width: 800, height: 400, channels: 3, background: { r: 200, g: 40, b: 40 } },
    })
      .png()
      .toBuffer();
    const uploaded = await uploadReadyBytes(s.owner, s.issueId, "shot.png", bigPng, "image/png");

    await login(s.owner);
    const thumbResponse = await downloadGet(new Request(`http://localhost/api/attachments/${uploaded.id}/download?thumb=1`), {
      params: Promise.resolve({ id: uploaded.id }),
    });
    expect(thumbResponse.status).toBe(302);
    const thumbUrl = thumbResponse.headers.get("location") ?? "";
    expect(thumbUrl).toContain(".thumb.webp");
    const fetched = await fetch(thumbUrl);
    expect(fetched.status).toBe(200);
    const thumbBytes = Buffer.from(await fetched.arrayBuffer());
    const meta = await sharp(thumbBytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(640);

    // The plain download still serves the original.
    const original = await downloadGet(new Request(`http://localhost/api/attachments/${uploaded.id}/download`), {
      params: Promise.resolve({ id: uploaded.id }),
    });
    expect(original.headers.get("location") ?? "").not.toContain(".thumb.webp");
    // Images render inline by default (lightbox, <img>) ...
    const disposition = (response: Response) =>
      decodeURIComponent(new URL(response.headers.get("location") ?? "").searchParams.get("response-content-disposition") ?? "");
    expect(disposition(original)).toMatch(/^inline;/);

    // ... and ?download=1 serves the same stored file as a forced download.
    const forced = await downloadGet(new Request(`http://localhost/api/attachments/${uploaded.id}/download?download=1`), {
      params: Promise.resolve({ id: uploaded.id }),
    });
    expect(forced.status).toBe(302);
    expect(forced.headers.get("location") ?? "").not.toContain(".thumb.webp");
    expect(disposition(forced)).toMatch(/^attachment;/);
  });
});

describe("meeting attachments", () => {
  async function withMeeting(s: Setup) {
    const ownerCtx = s.ctx(s.owner, "owner");
    await createSpace(ownerCtx, s.workspaceId, { key: "MTG", name: "Meetings" });
    const meeting = await createMeeting(ownerCtx, s.workspaceId, {
      projectKey: "ENG",
      spaceKey: "MTG",
      title: "Sprint planning",
      meetingDate: "2026-12-16",
      attendeeIds: [],
    });
    const [issue] = await db.select({ projectId: issues.projectId }).from(issues).where(eq(issues.id, s.issueId));
    if (!issue) throw new Error("missing issue");
    return { meetingId: meeting.id, projectId: issue.projectId, ownerCtx };
  }

  async function uploadMeetingBytes(user: { id: string }, meetingId: string, filename: string, bytes: Buffer, mimeType = "image/png") {
    await login(user);
    const result = await requestUploadAction({ meetingId, filename, sizeBytes: bytes.length, mimeType });
    if (!result.ok) throw new Error(`requestUpload failed: ${JSON.stringify(result)}`);
    const put = await fetch(result.data.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": result.data.contentType },
      body: new Uint8Array(bytes),
    });
    expect(put.status).toBe(200);
    const confirmed = await confirmUploadAction({ attachmentId: result.data.attachmentId });
    if (!confirmed.ok) throw new Error(`confirmUpload failed: ${JSON.stringify(confirmed)}`);
    return confirmed.data;
  }

  it("lets a member upload to a meeting with the issue policy, and shows it on the meeting", async () => {
    const s = await setup();
    const { meetingId, ownerCtx } = await withMeeting(s);
    const file = await uploadMeetingBytes(s.member, meetingId, "board.png", PNG_1x1);

    const [row] = await db.select().from(attachments).where(eq(attachments.id, file.id));
    expect(row).toMatchObject({ meetingId, issueId: null, pageId: null, commentId: null, uploadContext: "issue", status: "ready" });
    // No issue was touched, so there is no issue event for a meeting file.
    expect(await db.select().from(issueEvents).where(eq(issueEvents.type, "attachment_added"))).toHaveLength(0);

    const detail = await getMeeting(ownerCtx, s.workspaceId, meetingId);
    expect(detail.attachmentCount).toBe(1);
    expect(detail.attachments.map((a) => a.name)).toEqual(["board.png"]);
    const [listed] = (await listMeetings(ownerCtx, s.workspaceId, { projectKey: "ENG", scope: "upcoming", today: "2000-01-01" })).items;
    expect(listed?.attachmentCount).toBe(1);
  });

  it("requires exactly one parent, and refuses a comment context for a meeting", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    await login(s.member);
    const both = await requestUploadAction({ meetingId, issueId: s.issueId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(both.ok).toBe(false);
    const wrongContext = await requestUploadAction({
      meetingId,
      context: "comment",
      filename: "a.png",
      sizeBytes: 10,
      mimeType: "image/png",
    });
    expect(wrongContext.ok).toBe(false);
    if (!wrongContext.ok) expect(wrongContext.error.code).toBe("validation");
    expect(await db.select({ id: attachments.id }).from(attachments)).toHaveLength(0);
  });

  it("keeps the default limits: blocked types and the 25 MB cap", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    await login(s.member);
    const blocked = await requestUploadAction({ meetingId, filename: "tool.exe", sizeBytes: 10, mimeType: "application/x-dosexec" });
    expect(blocked.ok).toBe(false);
    const big = await requestUploadAction({
      meetingId,
      filename: "big.bin",
      sizeBytes: 26 * 1024 * 1024,
      mimeType: "application/octet-stream",
    });
    expect(big.ok).toBe(false);
    expect(await db.select({ id: attachments.id }).from(attachments)).toHaveLength(0);
  });

  it("hides another workspace's meeting as not found and writes nothing", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    await login(s.outsider);
    const result = await requestUploadAction({ meetingId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
    expect(await db.select({ id: attachments.id }).from(attachments)).toHaveLength(0);
  });

  it("lets viewers download but not upload or delete", async () => {
    const s = await setup();
    const { meetingId, projectId } = await withMeeting(s);
    const file = await uploadMeetingBytes(s.owner, meetingId, "board.png", PNG_1x1);
    // Restrict the project: the owner leads it, the member may only view.
    await db.insert(projectMembers).values([
      { projectId, userId: s.owner.id, role: "lead" },
      { projectId, userId: s.member.id, role: "viewer" },
    ]);

    await login(s.member);
    const upload = await requestUploadAction({ meetingId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(upload.ok).toBe(false);
    if (!upload.ok) expect(upload.error.code).toBe("forbidden");
    const removal = await deleteAttachmentAction({ attachmentId: file.id });
    expect(removal.ok).toBe(false);
    if (!removal.ok) expect(removal.error.code).toBe("forbidden");
    const response = await downloadGet(new Request("http://localhost/api/attachments/x/download"), {
      params: Promise.resolve({ id: file.id }),
    });
    expect(response.status).toBe(302);
  });

  it("does not let someone outside a restricted project download its meeting files", async () => {
    const s = await setup();
    const { meetingId, projectId } = await withMeeting(s);
    const file = await uploadMeetingBytes(s.owner, meetingId, "board.png", PNG_1x1);
    await db.insert(projectMembers).values({ projectId, userId: s.owner.id, role: "lead" });
    await login(s.member);
    const response = await downloadGet(new Request("http://localhost/api/attachments/x/download"), {
      params: Promise.resolve({ id: file.id }),
    });
    expect(response.status).not.toBe(302);
  });

  it("lets an editor delete a file someone else uploaded", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    const file = await uploadMeetingBytes(s.owner, meetingId, "board.png", PNG_1x1);
    await login(s.member);
    const result = await deleteAttachmentAction({ attachmentId: file.id });
    expect(result.ok).toBe(true);
    const [row] = await db.select().from(attachments).where(eq(attachments.id, file.id));
    expect(row?.deletedAt).not.toBeNull();
  });

  it("makes an archived meeting read-only for files, and writable again once restored", async () => {
    const s = await setup();
    const { meetingId, ownerCtx } = await withMeeting(s);
    const file = await uploadMeetingBytes(s.owner, meetingId, "board.png", PNG_1x1);
    await archiveMeeting(ownerCtx, s.workspaceId, { meetingId });
    await login(s.owner);
    const upload = await requestUploadAction({ meetingId, filename: "a.png", sizeBytes: 10, mimeType: "image/png" });
    expect(upload.ok).toBe(false);
    const removal = await deleteAttachmentAction({ attachmentId: file.id });
    expect(removal.ok).toBe(false);
    // History stays readable.
    const detail = await getMeeting(ownerCtx, s.workspaceId, meetingId);
    expect(detail.attachments).toHaveLength(1);
  });

  it("lists meeting files in storage settings under the meeting title", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    await uploadMeetingBytes(s.owner, meetingId, "board.png", PNG_1x1);
    const { files } = await listForWorkspace(s.ctx(s.owner, "owner"), s.workspaceId);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ name: "board.png", attachedTo: "Sprint planning" });
  });

  it("is enforced by the database: one owner per file, and meeting files go with the meeting", async () => {
    const s = await setup();
    const { meetingId } = await withMeeting(s);
    const base = { workspaceId: s.workspaceId, uploaderId: s.owner.id, filename: "a.png", mimeType: "image/png", sizeBytes: 1 };
    // No owner and two owners are both refused.
    await expect(db.insert(attachments).values({ ...base, storageKey: "k/none" })).rejects.toThrow();
    await expect(db.insert(attachments).values({ ...base, storageKey: "k/two", meetingId, issueId: s.issueId })).rejects.toThrow();
    await db.insert(attachments).values({ ...base, storageKey: "k/ok", meetingId });
    await db.execute(sql`delete from meetings where id = ${meetingId}`);
    expect(await db.select({ id: attachments.id }).from(attachments)).toHaveLength(0);
  });
});
