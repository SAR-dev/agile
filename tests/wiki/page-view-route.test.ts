import { eq } from "drizzle-orm";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WikiPageView from "@/app/w/[ws]/wiki/[space]/[pageId]/page";
import { PageViewClient } from "@/components/wiki/page-view";
import { pageVersions, spaces } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { publish } from "@/lib/wiki/drafts";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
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

vi.mock("@/components/wiki/page-view", () => ({ PageViewClient: () => null }));
vi.mock("@/components/projects/project-chat-panel", () => ({ ProjectChatPanel: () => null }));
vi.mock("@/components/shell/workspace-shell", () => ({ ShellBreadcrumb: () => null }));

const failures = vi.hoisted(() => ({ links: false }));
vi.mock("@/lib/wiki/page-links", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/wiki/page-links")>();
  return {
    ...original,
    resolvePageLinks: async (...args: unknown[]) => {
      if (failures.links) throw new Error("simulated link resolution failure");
      return original.resolvePageLinks(args[0] as never, args[1] as never, args[2] as never);
    },
  };
});

function ctxFor(userId: string, workspaceId: string): Ctx {
  return {
    userId,
    memberships: new Map([[workspaceId, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
}

function viewProps(node: ReactElement | ReactElement[] | null | undefined): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = viewProps(item);
      if (found) return found;
    }
    return null;
  }
  if (node.type === PageViewClient) return node.props as Record<string, unknown>;
  return viewProps((node.props as { children?: ReactElement | ReactElement[] })?.children);
}

beforeEach(async () => {
  await resetTestDb();
  failures.links = false;
});

async function setupSpace() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const ctx = ctxFor(owner.id, workspace.id);
  const project = await createProject({ workspaceId: workspace.id, key: "PLT" });
  const space = await createSpace(ctx, workspace.id, { key: "ENG", name: "Engineering" });
  await testDb.update(spaces).set({ projectId: project.id }).where(eq(spaces.id, space.id));
  const open = (pageId: string) =>
    WikiPageView({
      params: Promise.resolve({ ws: workspace.slug, space: space.key, pageId }),
      searchParams: Promise.resolve({}),
    });
  return { owner, workspace, ctx, space, open };
}

describe("wiki page view route", () => {
  it("opens a page in a project-linked space with and without page links", async () => {
    const { owner, workspace, ctx, space, open } = await setupSpace();
    const target = await createPage(ctx, workspace.id, space.key, { title: "Target", parentId: null });
    await publish(ctx, workspace.id, space.key, target.id, {
      title: "Target",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ text: "Hello", type: "text" }] }] },
    });
    const linking = await createPage(ctx, workspace.id, space.key, { title: "Linked", parentId: null });
    const linkedContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: target.id } }] },
        { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: "00000000-0000-4000-8000-999999999999" } }] },
      ],
    };
    await publish(ctx, workspace.id, space.key, linking.id, { title: "Linked", contentJson: linkedContent });

    actor.ctx = await loadCtxForUser(owner.id);

    const first = viewProps(await open(target.id));
    expect(first?.title).toBe("Target");
    expect(String(first?.initialHtml)).toContain("Hello");

    const second = viewProps(await open(linking.id));
    expect(second?.title).toBe("Linked");
    expect(String(second?.initialHtml)).toContain("Target");
  });

  it("degrades gracefully when link resolution or HTML rendering throws", async () => {
    const { owner, workspace, ctx, space, open } = await setupSpace();
    const page = await createPage(ctx, workspace.id, space.key, { title: "Resilient", parentId: null });
    await publish(ctx, workspace.id, space.key, page.id, {
      title: "Resilient",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ text: "Still readable", type: "text" }] }] },
    });
    actor.ctx = await loadCtxForUser(owner.id);

    failures.links = true;
    const withLinkFailure = viewProps(await open(page.id));
    expect(withLinkFailure?.title).toBe("Resilient");
    expect(String(withLinkFailure?.initialHtml)).toContain("Still readable");

    await testDb.update(pageVersions).set({ contentJson: { type: "doc", content: "corrupt" } });
    const withRenderFailure = viewProps(await open(page.id));
    expect(withRenderFailure?.title).toBe("Resilient");
    expect(withRenderFailure?.initialHtml).toBe("");
  });
});
