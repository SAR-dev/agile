import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";
import { getTicketViewData } from "@/lib/tickets/view-data";
import { formatTicketKey } from "@/lib/utils";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

const spies = vi.hoisted(() => ({
  listTickets: vi.fn(async () => []),
  ticketBacklinks: vi.fn(async () => []),
  listWorklogs: vi.fn(async () => []),
  listDevLinks: vi.fn(async () => []),
  listBranchTargets: vi.fn(async () => []),
  getUploadLimitsSafe: vi.fn(async () => ({ maxFiles: 5, maxBytes: 1024 })),
}));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/tickets/read-model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tickets/read-model")>()),
  listTickets: () => spies.listTickets(),
}));
vi.mock("@/lib/wiki/read-model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/wiki/read-model")>()),
  ticketBacklinks: () => spies.ticketBacklinks(),
}));
vi.mock("@/lib/tickets/worklogs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tickets/worklogs")>()),
  listWorklogs: () => spies.listWorklogs(),
}));
vi.mock("@/lib/devlinks/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/devlinks/service")>()),
  listDevLinks: () => spies.listDevLinks(),
}));
vi.mock("@/lib/integrations/connections", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/integrations/connections")>()),
  listBranchTargets: () => spies.listBranchTargets(),
}));
vi.mock("@/lib/images/policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/images/policy")>()),
  getUploadLimitsSafe: () => spies.getUploadLimitsSafe(),
}));

beforeEach(async () => {
  await resetTestDb();
  vi.clearAllMocks();
});

describe("getTicketViewData panel mode", () => {
  it("skips heavy loaders while keeping the same view shape", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, title: "Docked" });
    const key = formatTicketKey(project.key, ticket.number);
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };

    const panel = await getTicketViewData(ctx, workspace.id, key, { mode: "panel" });
    expect(panel.ticket.key).toBe(key);
    expect(panel.parents).toEqual([]);
    expect(panel.mentionedIn).toEqual([]);
    expect(panel.worklogs).toEqual([]);
    expect(panel.devLinks).toEqual([]);
    expect(panel.gitBranchTargets).toEqual([]);
    expect(panel.commentMaxFiles).toBe(0);
    expect(spies.listTickets).not.toHaveBeenCalled();
    expect(spies.ticketBacklinks).not.toHaveBeenCalled();
    expect(spies.listWorklogs).not.toHaveBeenCalled();
    expect(spies.listDevLinks).not.toHaveBeenCalled();
    expect(spies.listBranchTargets).not.toHaveBeenCalled();
    expect(spies.getUploadLimitsSafe).not.toHaveBeenCalled();

    const page = await getTicketViewData(ctx, workspace.id, key);
    expect(page.commentMaxFiles).toBe(5);
    expect(spies.listTickets).toHaveBeenCalledTimes(1);
    expect(spies.ticketBacklinks).toHaveBeenCalledTimes(1);
    expect(spies.listWorklogs).toHaveBeenCalledTimes(1);
    expect(spies.listDevLinks).toHaveBeenCalledTimes(1);
    expect(spies.listBranchTargets).toHaveBeenCalledTimes(1);
    expect(spies.getUploadLimitsSafe).toHaveBeenCalledTimes(1);
  });
});
