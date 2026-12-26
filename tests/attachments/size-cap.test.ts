import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { ABSOLUTE_MAX_FILE_SIZE_BYTES } from "@/lib/images/context";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

describe("attachments_size_cap_check", () => {
  it("matches the absolute upload ceiling", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
    const insert = (sizeBytes: number) =>
      db.insert(attachments).values({
        workspaceId: workspace.id,
        uploaderId: owner.id,
        ticketId: ticket.id,
        filename: "big.bin",
        mimeType: "application/octet-stream",
        sizeBytes,
        storageKey: `${workspace.id}/${sizeBytes}`,
      });

    await expect(insert(ABSOLUTE_MAX_FILE_SIZE_BYTES)).resolves.toBeDefined();
    await expect(insert(ABSOLUTE_MAX_FILE_SIZE_BYTES + 1)).rejects.toMatchObject({
      cause: { constraint: "attachments_size_cap_check" },
    });
  });
});
