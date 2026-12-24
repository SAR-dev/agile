import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";
import { epicOptions, findEpicOption, listEpics } from "@/lib/tickets/epic-options";
import { countTickets, listTickets } from "@/lib/tickets/read-model";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const make = (title: string, type?: string, parentId?: string) => createTicket({ projectId: project.id, title, type, parentId });
  return { ctx, workspace, project, make };
}

beforeEach(resetTestDb);

describe("backlog epic filter", () => {
  it("returns everything below the epic, at any depth, and nothing else", async () => {
    const { ctx, workspace, project, make } = await setup();
    const epic = await make("Checkout", "epic");
    const story = await make("Payment form", "story", epic.id);
    await make("Validate card", "subtask", story.id);
    await make("Unrelated", "story");
    const filters = { ancestorId: epic.id };
    const found = await listTickets(ctx, workspace.id, project.key, filters);
    expect(found.map((ticket) => ticket.title).sort()).toEqual(["Payment form", "Validate card"]);
    expect(await countTickets(ctx, workspace.id, project.key, filters)).toBe(2);
  });

  it("lists only real epics, including ones with nothing in them", async () => {
    const { ctx, workspace, project, make } = await setup();
    await make("Empty epic", "epic");
    const story = await make("Story without an epic", "story");
    await make("Its subtask", "subtask", story.id);
    expect((await listEpics(ctx, workspace.id, project.key)).map((epic) => epic.title)).toEqual(["Empty epic"]);
  });

  it("keeps a unique title as the URL value and tells same-named epics apart by id", () => {
    const epics = [
      { id: "a", number: 1, title: "Search" },
      { id: "b", number: 2, title: "Billing" },
      { id: "c", number: 3, title: "Billing" },
    ];
    const options = epicOptions("ENG", epics);
    expect(options.map((option) => option.value)).toEqual(["Search", "b", "c"]);
    expect(options[2]?.label).toBe("ENG-3 Billing");
    expect(findEpicOption(options, epics, "Search")?.id).toBe("a");
    expect(findEpicOption(options, epics, "c")?.id).toBe("c");
    // A view saved before the titles collided still resolves, to the older epic.
    expect(findEpicOption(options, epics, "Billing")?.id).toBe("b");
    expect(findEpicOption(options, epics, "Deleted epic")).toBeUndefined();
  });
});
