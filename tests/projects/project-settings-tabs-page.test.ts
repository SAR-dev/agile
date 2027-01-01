import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectSettingsPage from "@/app/w/[ws]/p/[key]/settings/page";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async () => (key: string) => key,
}));

const actor = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("@/lib/permissions/ctx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/permissions/ctx")>()),
  getCtx: async () => actor.ctx,
}));

/** Component type names anywhere in the returned element tree. */
function typeNames(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) typeNames(item, found);
    return found;
  }
  if (node && typeof node === "object" && "type" in node) {
    const element = node as ReactElement<{ children?: unknown }>;
    const type = element.type as { name?: string } | string;
    found.add(typeof type === "string" ? type : (type.name ?? "anonymous"));
    typeNames(element.props?.children, found);
  }
  return found;
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project settings page tabs", () => {
  it("loads only the active tab's sections and falls back to General for an unknown tab", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    actor.ctx = await loadCtxForUser(owner.id);
    const open = (tab?: string) =>
      ProjectSettingsPage({
        params: Promise.resolve({ ws: workspace.slug, key: project.key }),
        searchParams: Promise.resolve(tab ? { tab } : {}),
      });

    const labels = typeNames(await open("labels"));
    expect(labels.has("ProjectLabelsClient")).toBe(true);
    expect(labels.has("GeneralSettingsClient")).toBe(false);
    expect(labels.has("ProjectMembersClient")).toBe(false);

    const fallback = typeNames(await open("bogus"));
    expect(fallback.has("GeneralSettingsClient")).toBe(true);
    expect(fallback.has("ProjectLabelsClient")).toBe(false);

    const members = typeNames(await open("members"));
    expect(members.has("ProjectMembersClient")).toBe(true);
    expect(members.has("GeneralSettingsClient")).toBe(false);
  });
});
