import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTicketAction, updateTicketAction } from "@/app/actions/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { checkDescriptionJson, descriptionContent, isEmptyDescription, plainTextToHtml } from "@/lib/tickets/description";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { formatTicketKey } from "@/lib/utils";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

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

const ATTACHMENT = "/api/attachments/00000000-0000-4000-8000-000000000001/download";

/** One document holding every mark and node the ticket editor can produce. */
const RICH_DOC = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Release notes" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "bold", marks: [{ type: "bold" }] },
        { type: "text", text: " italic", marks: [{ type: "italic" }] },
        { type: "text", text: " code", marks: [{ type: "code" }] },
        { type: "text", text: " struck", marks: [{ type: "strike" }] },
        { type: "text", text: " under", marks: [{ type: "underline" }] },
        { type: "text", text: " docs", marks: [{ type: "link", attrs: { href: "https://example.test/docs" } }] },
      ],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "line one" }, { type: "hardBreak" }, { type: "text", text: "line two" }],
    },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "quoted" }] }] },
    { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const x = 1;" }] },
    {
      type: "bulletList",
      content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "bullet" }] }] }],
    },
    {
      type: "orderedList",
      attrs: { start: 1 },
      content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "numbered" }] }] }],
    },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: true },
          content: [{ type: "paragraph", content: [{ type: "text", text: "todo" }] }],
        },
      ],
    },
    { type: "horizontalRule" },
    { type: "image", attrs: { src: ATTACHMENT, alt: "screenshot" } },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableHeader",
              attrs: { colspan: 1, rowspan: 1 },
              content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
            },
          ],
        },
        {
          type: "tableRow",
          content: [
            {
              type: "tableCell",
              attrs: { colspan: 1, rowspan: 1 },
              content: [{ type: "paragraph", content: [{ type: "text", text: "C" }] }],
            },
          ],
        },
      ],
    },
  ],
};

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"] as const]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const { token } = await createSession(owner.id);
  state.jar.set(SESSION_COOKIE, token);
  return { owner, workspace, project, ctx };
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("checkDescriptionJson: golden rule 5", () => {
  it("accepts a document with every mark and node the editor can produce", () => {
    expect(checkDescriptionJson(RICH_DOC)).toBeNull();
  });

  it("rejects anything that is not a document root", () => {
    expect(checkDescriptionJson({ type: "paragraph" })).toBe("Description must be a document");
    expect(checkDescriptionJson("plain")).toBe("Description must be a document");
    expect(checkDescriptionJson(null)).toBe("Description must be a document");
  });

  it("rejects unsupported node and mark types", () => {
    expect(checkDescriptionJson({ type: "doc", content: [{ type: "script", content: [] }] })).toMatch(/unsupported block/);
    expect(
      checkDescriptionJson({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "onClick" }] }] }],
      }),
    ).toMatch(/unsupported formatting/);
  });

  it("rejects unsafe links and images that are not attachments", () => {
    const badLink = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
      ],
    };
    expect(checkDescriptionJson(badLink)).toBe("Description contains an unsafe link");

    const badImage = { type: "doc", content: [{ type: "image", attrs: { src: "https://evil.test/x.png" } }] };
    expect(checkDescriptionJson(badImage)).toMatch(/not an attachment/);
  });

  it("accepts an image whose alt, title, width and height are null, as the editor produces them", () => {
    const pasted = {
      type: "doc",
      content: [{ type: "image", attrs: { src: ATTACHMENT, alt: null, title: null, width: null, height: null } }],
    };
    expect(checkDescriptionJson(pasted)).toBeNull();
  });

  it("still rejects an image label that is not a string or is too long", () => {
    const numeric = { type: "doc", content: [{ type: "image", attrs: { src: ATTACHMENT, alt: 5 } }] };
    expect(checkDescriptionJson(numeric)).toBe("Description contains an invalid image label");
    const long = { type: "doc", content: [{ type: "image", attrs: { src: ATTACHMENT, title: "x".repeat(2001) } }] };
    expect(checkDescriptionJson(long)).toBe("Description contains an invalid image label");
  });

  it("rejects an invalid heading level", () => {
    expect(checkDescriptionJson({ type: "doc", content: [{ type: "heading", attrs: { level: 9 }, content: [] }] })).toMatch(
      /heading level/,
    );
    expect(checkDescriptionJson({ type: "doc", content: [{ type: "heading", attrs: { level: "2" }, content: [] }] })).toMatch(
      /heading level/,
    );
  });

  it("bounds depth so a hostile payload cannot blow the stack", () => {
    let node: Record<string, unknown> = { type: "paragraph" };
    for (let index = 0; index < 40; index += 1) node = { type: "listItem", content: [node] };
    expect(checkDescriptionJson({ type: "doc", content: [node] })).toBe("Description is nested too deeply");
  });
});

describe("descriptionContent: the editor is seeded with the stored JSON", () => {
  it("returns the stored document unchanged instead of a reduced HTML rendering", () => {
    const ticket = { descriptionJson: RICH_DOC as Record<string, unknown>, description: "flattened plain text" };
    expect(descriptionContent(ticket)).toBe(RICH_DOC);
  });

  it("falls back to paragraphs only when there is no stored JSON", () => {
    expect(descriptionContent({ descriptionJson: null, description: "one\n\ntwo" })).toBe("<p>one</p><p>two</p>");
    expect(plainTextToHtml(null)).toBe("");
  });
});

describe("description round trip through the database", () => {
  it("keeps every mark and node across create, reload and a second save", async () => {
    const { workspace, project, ctx } = await setup();
    const created = await create(ctx, workspace.id, {
      projectKey: project.key,
      title: "Round trip",
      descriptionJson: RICH_DOC,
    });
    const key = formatTicketKey(project.key, created.number);

    const reloaded = await getByKey(ctx, workspace.id, key);
    expect(reloaded.descriptionJson).toEqual(RICH_DOC);
    // The editor is seeded with this exact object, so saving again cannot flatten it.
    expect(descriptionContent(reloaded)).toEqual(RICH_DOC);

    await update(ctx, workspace.id, key, { descriptionJson: RICH_DOC });
    const second = await getByKey(ctx, workspace.id, key);
    expect(second.descriptionJson).toEqual(RICH_DOC);
    expect(second.description).toBe(reloaded.description);
  });

  it("rejects a hostile description at the action boundary", async () => {
    const { workspace, project } = await setup();
    const result = await createTicketAction({
      workspaceId: workspace.id,
      projectKey: project.key,
      title: "Injection",
      descriptionJson: { type: "doc", content: [{ type: "script", content: [] }] },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
  });

  it("rejects an implausible due-date year", async () => {
    const { workspace, project } = await setup();
    const created = await createTicketAction({ workspaceId: workspace.id, projectKey: project.key, title: "Due date" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const result = await updateTicketAction({ workspaceId: workspace.id, key: created.data.key, dueDate: "0002-12-15" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");

    const good = await updateTicketAction({ workspaceId: workspace.id, key: created.data.key, dueDate: "2026-12-15" });
    expect(good.ok).toBe(true);
  });
});

describe("isEmptyDescription: a cleared editor is not a draft", () => {
  it("treats an empty paragraph and a missing document as empty", () => {
    expect(isEmptyDescription(null)).toBe(true);
    expect(isEmptyDescription({ type: "doc", content: [{ type: "paragraph" }] })).toBe(true);
    expect(isEmptyDescription({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "   " }] }] })).toBe(true);
  });

  it("treats text, an image or a rule as content", () => {
    expect(isEmptyDescription({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }] })).toBe(false);
    expect(isEmptyDescription({ type: "doc", content: [{ type: "image", attrs: { src: ATTACHMENT } }] })).toBe(false);
    expect(isEmptyDescription({ type: "doc", content: [{ type: "horizontalRule" }] })).toBe(false);
  });
});
