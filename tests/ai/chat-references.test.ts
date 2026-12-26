// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { mentionAt } from "@/components/projects/project-chat-references";
import { db } from "@/db/index";
import { pages } from "@/db/schema/wiki";
import {
  detectReferences,
  formatReferences,
  loadReferenceContext,
  lookupReferences,
  REFERENCES_CAP,
  searchReferences,
} from "@/lib/ai/chat-references";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { publish } from "@/lib/wiki/drafts";
import { createPage } from "@/lib/wiki/pages";
import { createSpace, updateSpace } from "@/lib/wiki/spaces";
import { ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

beforeEach(async () => {
  await resetTestDb();
});

describe("reference budget", () => {
  it("fits five long items and marks what was cut", () => {
    const items = Array.from({ length: 5 }, (_, i) => ({ label: `P${i}`, detail: "Space", body: "x".repeat(20_000) }));
    const { block, shortened } = formatReferences(items);
    expect(block.length).toBeLessThanOrEqual(REFERENCES_CAP);
    expect(shortened).toHaveLength(5);
  });

  it("gives a short item's unused room to a long one", () => {
    const { shortened } = formatReferences([
      { label: "short", detail: "s", body: "hi" },
      { label: "long", detail: "s", body: "x".repeat(5_900) },
    ]);
    expect(shortened).toEqual([]);
  });
});

describe("mentionAt", () => {
  it("finds a mention, including right after Japanese text, but not in an email address", () => {
    expect(mentionAt("see @lau", 8)).toEqual({ start: 4, query: "lau" });
    expect(mentionAt("これは@手順", 6)).toEqual({ start: 3, query: "手順" });
    expect(mentionAt("a@example.com", 13)).toBeNull();
    expect(mentionAt("@ later", 7)).toBeNull();
  });
});

describe("reference access", () => {
  it("offers and loads a page only while the person may read it", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await ensureDefaultStatuses(workspace.id);
    await ensureDefaultTypes(workspace.id);
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const project = await createProject({ workspaceId: workspace.id, key: "REF" });
    const ownerCtx = await loadCtxForUser(owner.id, workspace.id);
    const space = await createSpace(ownerCtx, workspace.id, { name: "Team", key: "TEAM" });
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Release steps" });
    const scope = {
      ctx: await loadCtxForUser(member.id, workspace.id),
      workspaceId: workspace.id,
      projectId: project.id,
      projectKey: project.key,
    };
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Release steps",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Tag the build." }] }] },
    });

    expect((await searchReferences(scope, "release")).map((r) => r.id)).toEqual([page.id]);
    const ids = await detectReferences(scope, `read /w/x/wiki/TEAM/${page.id} please`);
    const found = await lookupReferences(scope, ids);
    expect((await loadReferenceContext(scope, found)).block).toContain("Tag the build.");

    await updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "none" });
    expect(await searchReferences(scope, "release")).toEqual([]);
    expect(await lookupReferences(scope, ids)).toEqual([]);

    await updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "edit" });
    await db.update(pages).set({ archivedAt: new Date() }).where(eq(pages.id, page.id));
    expect(await lookupReferences(scope, ids)).toEqual([]);
  });
});
