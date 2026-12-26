// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { referenceFiles } from "@/lib/ai/reference-files";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

describe("reference files", () => {
  it("lists only ready, live files of the referenced ticket", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
    const file = (filename: string, extra: object = {}) => ({
      workspaceId: workspace.id,
      uploaderId: owner.id,
      ticketId: ticket.id,
      filename,
      mimeType: "text/plain",
      sizeBytes: 1,
      storageKey: filename,
      status: "ready" as const,
      ...extra,
    });
    await db.insert(attachments).values([file("ok"), file("pending", { status: "pending" }), file("gone", { deletedAt: new Date() })]);
    expect((await referenceFiles([{ kind: "ticket", id: ticket.id }])).map((item) => item.name)).toEqual(["ok"]);
    expect(await referenceFiles([])).toEqual([]);
  });
});
