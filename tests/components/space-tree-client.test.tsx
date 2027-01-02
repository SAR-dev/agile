// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTree, mergeNavNodes, pageIdFromPath, SpaceTreeClient } from "@/components/wiki/space-tree-client";
import type { PageNavNode } from "@/lib/wiki/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  archive: vi.fn(),
  create: vi.fn(),
  move: vi.fn(),
  branch: vi.fn(),
  children: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/w/demo/wiki/DOCS/00000000-0000-4000-a000-000000000001/edit",
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));
vi.mock("@/app/actions/wiki-pages", () => ({
  archivePageAction: (input: unknown) => mocks.archive(input),
  createPageAction: (input: unknown) => mocks.create(input),
  movePageAction: (input: unknown) => mocks.move(input),
  treeBranchAction: (input: unknown) => mocks.branch(input),
  treeChildrenAction: (input: unknown) => mocks.children(input),
}));
vi.mock("@/components/wiki/rename-page-dialog", () => ({ RenamePageDialog: () => null }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

const ID1 = "00000000-0000-4000-a000-000000000001";
const ID2 = "00000000-0000-4000-a000-000000000002";
const ID3 = "00000000-0000-4000-a000-000000000003";

const node = (id: string, overrides: Partial<PageNavNode> = {}): PageNavNode => ({
  id,
  title: `Page ${id.slice(-1)}`,
  parentId: null,
  rank: null,
  archived: false,
  hasChildren: false,
  restricted: false,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  mocks.archive.mockResolvedValue({ ok: true, data: {} });
  mocks.create.mockResolvedValue({ ok: true, data: { id: ID3, title: "New page" } });
  mocks.move.mockResolvedValue({ ok: true, data: {} });
  mocks.branch.mockResolvedValue({ ok: true, data: [] });
  mocks.children.mockResolvedValue({ ok: true, data: [] });
});
afterEach(() => cleanup());

describe("space tree helpers", () => {
  it("extracts a page id only from a wiki page route", () => {
    expect(pageIdFromPath(`/w/demo/wiki/DOCS/${ID1}/edit`)).toBe(ID1);
    expect(pageIdFromPath("/w/demo/wiki/DOCS/settings")).toBeUndefined();
    expect(pageIdFromPath("/w/demo/p/ENG/board")).toBeUndefined();
  });

  it("builds a nested tree, skipping archived and orphaned rows", () => {
    const built = buildTree([
      node(ID1, { hasChildren: true }),
      node(ID2, { parentId: ID1 }),
      node(ID3, { parentId: "missing-parent" }),
      node("archived", { archived: true }),
    ]);
    expect(built.map((item) => item.id)).toEqual([ID1, ID3]);
    expect(built[0]?.children?.map((item) => item.id)).toEqual([ID2]);
    expect(built[0]?.lazy).toBe(false);
  });

  it("marks unloaded parents as lazy", () => {
    const built = buildTree([node(ID1, { hasChildren: true })], new Set());
    expect(built[0]?.lazy).toBe(true);
  });

  it("replaces matching ids when merging nav nodes", () => {
    const merged = mergeNavNodes([node(ID1), node(ID2)], [node(ID1, { title: "Renamed" }), node(ID3)]);
    expect(merged.map((item) => item.title)).toEqual(["Renamed", "Page 2", "Page 3"]);
  });
});

describe("SpaceTreeClient", () => {
  const ui = (nodes: PageNavNode[] = [node(ID1, { hasChildren: true }), node(ID2, { parentId: ID1 })]) =>
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <SpaceTreeClient workspaceSlug="demo" workspaceId="w1" spaceKey="DOCS" nodes={nodes} canEdit />
      </NextIntlClientProvider>,
    );

  it("renders the tree with the active page", () => {
    ui();
    expect(screen.getByRole("treeitem", { name: /Page 1/ })).toBeTruthy();
    expect(screen.getByRole("treeitem", { name: /Page 2/ })).toBeTruthy();
  });

  it("creates a child page from the row menu", async () => {
    ui();
    const trigger = screen.getAllByRole("button", {
      name: new RegExp(en.wiki.pageActionsNamed.replace("{label}", "Page 1")),
    })[0] as HTMLElement;
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wiki.addChildPage) }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({ workspaceId: "w1", spaceKey: "DOCS", parentId: ID1 });
    expect(mocks.push).toHaveBeenCalledWith(`/w/demo/wiki/DOCS/${ID3}/edit`);
  });

  it("archives a page after confirmation", async () => {
    ui();
    const trigger = screen.getAllByRole("button", {
      name: new RegExp(en.wiki.pageActionsNamed.replace("{label}", "Page 2")),
    })[0] as HTMLElement;
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wiki.archivePage) }));
    fireEvent.click(await screen.findByRole("button", { name: en.wikiPage.archive }));
    await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith({ workspaceId: "w1", spaceKey: "DOCS", pageId: ID2 }));
  });

  it("reports a failed archive", async () => {
    mocks.archive.mockResolvedValueOnce({ ok: false, error: { message: "Blocked" } });
    ui();
    const trigger = screen.getAllByRole("button", {
      name: new RegExp(en.wiki.pageActionsNamed.replace("{label}", "Page 2")),
    })[0] as HTMLElement;
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wiki.archivePage) }));
    fireEvent.click(await screen.findByRole("button", { name: en.wikiPage.archive }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Blocked"));
  });
});
