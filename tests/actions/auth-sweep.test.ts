import { describe, expect, it, vi } from "vitest";
import * as admin from "@/app/actions/admin";
import * as ai from "@/app/actions/ai";
import * as automations from "@/app/actions/automations";
import * as comments from "@/app/actions/comments";
import * as dayPlan from "@/app/actions/day-plan";
import * as feedback from "@/app/actions/feedback";
import * as integrations from "@/app/actions/integrations";
import * as invites from "@/app/actions/invites";
import * as meetings from "@/app/actions/meetings";
import * as notes from "@/app/actions/notes";
import * as notifications from "@/app/actions/notifications";
import * as people from "@/app/actions/people";
import * as places from "@/app/actions/places";
import * as preferences from "@/app/actions/preferences";
import * as projectChat from "@/app/actions/project-chat";
import * as projectNav from "@/app/actions/project-nav";
import * as projects from "@/app/actions/projects";
import * as search from "@/app/actions/search";
import * as sprints from "@/app/actions/sprints";
import * as tickets from "@/app/actions/tickets";
import * as webhooks from "@/app/actions/webhooks";
import * as wikiComments from "@/app/actions/wiki-comments";
import * as wikiPages from "@/app/actions/wiki-pages";
import * as wikiSpaces from "@/app/actions/wiki-spaces";
import * as workflows from "@/app/actions/workflows";
import * as workspaces from "@/app/actions/workspaces";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const U = "00000000-0000-4000-8000-000000000001";
/** A superset of common schema fields: Zod strips unknown keys, so most actions reach requireCtx. */
const INPUT = {
  workspaceId: U,
  id: U,
  key: "ENG-1",
  projectKey: "ENG",
  projectId: U,
  spaceKey: "DOCS",
  spaceId: U,
  pageId: U,
  commentId: U,
  parentId: U,
  rootId: U,
  placeId: U,
  leaveId: U,
  userId: U,
  assigneeId: U,
  leadId: U,
  statusId: U,
  typeId: U,
  sprintId: U,
  releaseId: U,
  componentId: U,
  labelId: U,
  fieldId: U,
  templateId: U,
  workflowId: U,
  status: "todo",
  priority: "medium",
  category: "todo",
  color: "red",
  kind: "bug",
  name: "Test",
  title: "Test",
  summary: "Test",
  description: "Test",
  body: "Test",
  bodyText: "Test",
  bodyJson: { type: "doc", content: [] },
  note: "Test",
  ws: "demo",
  slug: "docker",
  email: "member@example.test",
  date: "2027-01-02",
  startsOn: "2027-01-02",
  endsOn: "2027-01-03",
  startDate: "2027-01-02",
  dueDate: "2027-01-03",
  startsAt: "2027-01-02T10:00:00.000Z",
  durationMinutes: 30,
  capacity: 4,
  archived: true,
  pinned: true,
  resolved: true,
  starred: true,
  linked: true,
  enabled: true,
  voted: true,
  done: true,
  resolvedComment: true,
  timezone: "UTC",
  locale: "en",
  theme: "dark",
  digest: "daily",
  landing: "board",
  channel: "inApp",
  type: "mentioned",
  emoji: "👍",
  url: "https://example.com",
  userIds: [U],
  orderedIds: [U],
  labelIds: [U],
  assigneeIds: [U],
  triageAssigneeIds: [U],
  ids: [U],
};

const MODULES = [
  admin,
  ai,
  automations,
  comments,
  dayPlan,
  feedback,
  integrations,
  invites,
  meetings,
  notes,
  notifications,
  people,
  places,
  preferences,
  projectChat,
  projectNav,
  projects,
  search,
  sprints,
  tickets,
  webhooks,
  wikiComments,
  wikiPages,
  wikiSpaces,
  workflows,
  workspaces,
] as const;

describe("server action authentication sweep", () => {
  it("rejects every exported action when signed out", async () => {
    state.jar.clear();
    let checked = 0;
    for (const mod of MODULES) {
      for (const [name, action] of Object.entries(mod)) {
        if (typeof action !== "function") continue;
        // Actions that take no input (e.g. myWorkspacesAction, rotateFeedTokenAction).
        const result = await (action as (input: unknown) => Promise<{ ok: boolean }>)(INPUT);
        expect(result.ok, `${mod === admin ? "admin" : "action"}.${name}`).toBe(false);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it("maps owner calls with arbitrary ids to ActionResult instead of throwing", async () => {
    const { createUser, createWorkspace } = await import("../factories/workspaces");
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { token } = await createSession(owner.id);
    state.jar.set(SESSION_COOKIE, token);
    const input = { ...INPUT, workspaceId: workspace.id, ws: workspace.slug };

    let checked = 0;
    for (const mod of MODULES) {
      for (const action of Object.values(mod)) {
        if (typeof action !== "function") continue;
        const result = await (action as (value: unknown) => Promise<{ ok: boolean }>)(input);
        expect(typeof result?.ok).toBe("boolean");
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it("maps invalid or unauthorized member calls to ActionResult instead of throwing", async () => {
    const { createMembership, createUser, createWorkspace } = await import("../factories/workspaces");
    const user = await createUser();
    const workspace = await createWorkspace({ ownerId: (await createUser()).id });
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
    const { token } = await createSession(user.id);
    state.jar.set(SESSION_COOKIE, token);
    const input = { ...INPUT, workspaceId: workspace.id, ws: workspace.slug };

    let checked = 0;
    for (const mod of MODULES) {
      for (const [name, action] of Object.entries(mod)) {
        if (typeof action !== "function") continue;
        const result = await (action as (value: unknown) => Promise<{ ok: boolean }>)(input);
        expect(typeof result?.ok, `${name}`).toBe("boolean");
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });
});
