// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { PageNavNode } from "@/lib/wiki/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/w/acme/wiki/ENG",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/actions/wiki-pages", () => ({
  createPageAction: vi.fn(),
  movePageAction: vi.fn(),
  treeBranchAction: vi.fn(),
  treeChildrenAction: vi.fn(),
}));

import { ancestorIds, filterTree, visibleItems } from "@/components/wiki/page-tree";
import { buildTree, mergeNavNodes, pageIdFromPath } from "@/components/wiki/space-tree-client";

const PAGE = "5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10";

function nav(id: string, parentId: string | null = null, extra: Partial<PageNavNode> = {}): PageNavNode {
  return { id, parentId, title: id, rank: "a0", archived: false, restricted: false, hasChildren: false, ...extra };
}

describe("pageIdFromPath", () => {
  it("reads the page id from view and edit routes", () => {
    expect(pageIdFromPath(`/w/acme/wiki/ENG/${PAGE}`)).toBe(PAGE);
    expect(pageIdFromPath(`/w/acme/wiki/ENG/${PAGE}/edit`)).toBe(PAGE);
  });

  it("ignores non-page wiki routes and other areas", () => {
    expect(pageIdFromPath("/w/acme/wiki/ENG")).toBeUndefined();
    expect(pageIdFromPath("/w/acme/wiki/ENG/settings")).toBeUndefined();
    expect(pageIdFromPath("/w/acme/wiki/ENG/not-a-uuid")).toBeUndefined();
    expect(pageIdFromPath(`/w/acme/tickets/${PAGE}`)).toBeUndefined();
  });
});

describe("buildTree", () => {
  it("nests children under their parent and keeps input order", () => {
    const tree = buildTree([nav("a"), nav("b"), nav("a1", "a"), nav("b1", "b"), nav("a2", "a")]);
    expect(tree.map((node) => node.id)).toEqual(["a", "b"]);
    expect(tree[0]?.children?.map((node) => node.id)).toEqual(["a1", "a2"]);
    expect(tree[1]?.children?.map((node) => node.id)).toEqual(["b1"]);
  });

  it("skips archived pages and surfaces their children as roots", () => {
    const tree = buildTree([nav("a", null, { archived: true }), nav("a1", "a")]);
    expect(tree.map((node) => node.id)).toEqual(["a1"]);
  });

  it("treats a child whose parent is not in the list as a root", () => {
    const tree = buildTree([nav("orphan", "missing-parent")]);
    expect(tree.map((node) => node.id)).toEqual(["orphan"]);
  });

  it("marks unloaded branches lazy only in lazy mode", () => {
    const nodes = [nav("root", null, { hasChildren: true }), nav("leaf")];
    expect(buildTree(nodes)[0]?.lazy).toBe(false);

    const lazy = buildTree(nodes, new Set());
    expect(lazy[0]?.lazy).toBe(true);
    expect(lazy[1]?.lazy).toBe(false);

    const loaded = buildTree(nodes, new Set(["root"]));
    expect(loaded[0]?.lazy).toBe(false);
  });

  it("stops marking a node lazy once its children are in the list", () => {
    const tree = buildTree([nav("root", null, { hasChildren: true }), nav("child", "root")], new Set());
    expect(tree[0]?.lazy).toBe(false);
    expect(tree[0]?.children?.map((node) => node.id)).toEqual(["child"]);
  });
});

describe("mergeNavNodes", () => {
  it("replaces rows with the same id and appends new ones", () => {
    const merged = mergeNavNodes([nav("a", null, { title: "old" }), nav("b")], [nav("a", null, { title: "new" }), nav("c")]);
    expect(merged.map((node) => [node.id, node.title])).toEqual([
      ["a", "new"],
      ["b", "b"],
      ["c", "c"],
    ]);
  });
});

const tree = [
  {
    id: "root",
    title: "Root",
    children: [
      { id: "child", title: "Child", children: [{ id: "grandchild", title: "Grandchild" }] },
      { id: "sibling", title: "Sibling" },
    ],
  },
];

describe("ancestorIds", () => {
  it("returns the trail from the root down to the target, excluding it", () => {
    expect(ancestorIds(tree, "grandchild")).toEqual(["root", "child"]);
    expect(ancestorIds(tree, "child")).toEqual(["root"]);
  });

  it("returns nothing for a root or an unknown id", () => {
    expect(ancestorIds(tree, "root")).toEqual([]);
    expect(ancestorIds(tree, "missing")).toEqual([]);
  });
});

describe("visibleItems", () => {
  it("skips collapsed subtrees and reports depth and parent", () => {
    const collapsed = visibleItems(tree, new Set());
    expect(collapsed.map((item) => item.node.id)).toEqual(["root"]);

    const expanded = visibleItems(tree, new Set(["root", "child"]));
    expect(expanded.map((item) => item.node.id)).toEqual(["root", "child", "grandchild", "sibling"]);
    expect(expanded.map((item) => item.depth)).toEqual([0, 1, 2, 1]);
    expect(expanded.find((item) => item.node.id === "grandchild")?.parentId).toBe("child");
  });
});

describe("filterTree", () => {
  it("keeps matches and their ancestors, dropping unrelated branches", () => {
    const filtered = filterTree(tree, "grand");
    expect(filtered.map((node) => node.id)).toEqual(["root"]);
    expect(filtered[0]?.children?.map((node) => node.id)).toEqual(["child"]);
    expect(filtered[0]?.children?.[0]?.children?.map((node) => node.id)).toEqual(["grandchild"]);
  });

  it("matches titles case-insensitively and returns the tree for a blank term", () => {
    expect(filterTree(tree, "SIBLING")[0]?.children?.map((node) => node.id)).toEqual(["sibling"]);
    expect(filterTree(tree, "   ")).toBe(tree);
    expect(filterTree(tree, "nothing matches")).toEqual([]);
  });
});
