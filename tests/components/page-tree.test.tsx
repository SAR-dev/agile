// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ancestorIds, filterTree, PageTree, type PageTreeNode, visibleItems } from "@/components/wiki/page-tree";
import en from "@/messages/en.json";

const nodes: PageTreeNode[] = [
  {
    id: "guide",
    title: "Guide",
    children: [
      { id: "install", title: "Installation" },
      { id: "usage", title: "Usage", children: [{ id: "shortcuts", title: "Keyboard shortcuts" }] },
    ],
  },
  { id: "api", title: "API reference", restricted: true },
  { id: "lazy", title: "Lazy branch", lazy: true },
];

afterEach(() => cleanup());
beforeEach(() => window.localStorage.clear());

const ui = (props: Partial<React.ComponentProps<typeof PageTree>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ wiki: en.wiki, common: en.common }}>
      <PageTree nodes={nodes} hrefFor={(id) => `/w/demo/wiki/DOCS/${id}`} {...props} />
    </NextIntlClientProvider>,
  );

describe("tree helpers", () => {
  it("finds ancestors of a nested node, and none for roots or strangers", () => {
    expect(ancestorIds(nodes, "shortcuts")).toEqual(["guide", "usage"]);
    expect(ancestorIds(nodes, "guide")).toEqual([]);
    expect(ancestorIds(nodes, "missing")).toEqual([]);
  });

  it("filters by title keeping ancestors and their matching children", () => {
    const filtered = filterTree(nodes, "key");
    expect(filtered.map((node) => node.id)).toEqual(["guide"]);
    expect(filtered[0]?.children?.map((node) => node.id)).toEqual(["usage"]);
    expect(filterTree(nodes, "  ")).toBe(nodes);
    expect(filterTree(nodes, "zzz")).toEqual([]);
  });

  it("lists only the visible rows for the expanded set", () => {
    expect(visibleItems(nodes, new Set()).map((item) => item.node.id)).toEqual(["guide", "api", "lazy"]);
    expect(visibleItems(nodes, new Set(["guide"])).map((item) => `${item.depth}:${item.node.id}`)).toEqual([
      "0:guide",
      "1:install",
      "1:usage",
      "0:api",
      "0:lazy",
    ]);
  });
});

describe("PageTree", () => {
  it("renders links for every root and opens the active page's trail", async () => {
    ui({ activeId: "shortcuts" });
    expect(screen.getByRole("treeitem", { name: /Keyboard shortcuts/ }).getAttribute("href")).toBe("/w/demo/wiki/DOCS/shortcuts");
    expect(screen.getByRole("treeitem", { name: /Installation/ })).toBeTruthy();
  });

  it("filters rows from the search box", async () => {
    const many: PageTreeNode[] = [
      ...nodes,
      { id: "extra1", title: "Extra one" },
      { id: "extra2", title: "Extra two" },
      { id: "extra3", title: "Extra three" },
    ];
    ui({ nodes: many });
    const search = screen.getByLabelText(en.wiki.filterPages);
    fireEvent.change(search, { target: { value: "installation" } });
    expect(await screen.findByRole("treeitem", { name: /Installation/ })).toBeTruthy();
    expect(screen.queryByRole("treeitem", { name: /API reference/ })).toBeNull();
  });

  it("collapses and expands a branch from its toggle", async () => {
    ui();
    const toggle = screen.getByRole("button", { name: new RegExp(en.wiki.collapseNamed.replace("{label}", "Guide")) });
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.queryByRole("treeitem", { name: /Installation/ })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.wiki.expandNamed.replace("{label}", "Guide")) }));
    expect(await screen.findByRole("treeitem", { name: /Installation/ })).toBeTruthy();
  });

  it("loads lazy children when the branch is expanded", async () => {
    const onLoadChildren = vi.fn(async () => undefined);
    ui({ onLoadChildren, nodes: [{ id: "lazy", title: "Lazy branch", lazy: true }] });
    await waitFor(() => expect(onLoadChildren).toHaveBeenCalledWith("lazy"));
  });

  it("calls row actions from the overflow menu", async () => {
    const onRename = vi.fn();
    const onArchive = vi.fn();
    const onAddPage = vi.fn();
    ui({ onRename, onArchive, onAddPage });
    const triggers = screen.getAllByRole("button", { name: new RegExp(en.wiki.pageActionsNamed.replace("{label}", "Guide")) });
    fireEvent.pointerDown(triggers[0] as HTMLElement, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wiki.renamePage) }));
    expect(onRename).toHaveBeenCalledWith(expect.objectContaining({ id: "guide" }));
    fireEvent.pointerDown(triggers[0] as HTMLElement, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.wiki.archivePage) }));
    expect(onArchive).toHaveBeenCalledWith(expect.objectContaining({ id: "guide" }));
  });

  it("remembers the expanded set in localStorage", async () => {
    ui({ storageKey: "docs" });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(en.wiki.collapseNamed.replace("{label}", "Guide")) }));
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("wiki.tree.expanded:docs") ?? "[]")).not.toContain("guide"));
  });


  it("moves focus with arrow keys, Home and End", () => {
    const { container } = ui();
    const item = (id: string) => container.querySelector(`[data-tree-id="${id}"]`) as HTMLElement;
    fireEvent.focus(item("guide"));
    fireEvent.keyDown(item("guide"), { key: "ArrowDown" });
    expect(document.activeElement?.getAttribute("data-tree-id")).toBe("install");
    fireEvent.keyDown(item("install"), { key: "ArrowDown" });
    expect(document.activeElement?.getAttribute("data-tree-id")).toBe("usage");
    fireEvent.keyDown(item("usage"), { key: "ArrowUp" });
    expect(document.activeElement?.getAttribute("data-tree-id")).toBe("install");
    fireEvent.keyDown(item("install"), { key: "End" });
    expect(document.activeElement?.getAttribute("data-tree-id")).toBe("lazy");
    fireEvent.keyDown(item("lazy"), { key: "Home" });
    expect(document.activeElement?.getAttribute("data-tree-id")).toBe("guide");
  });

  it("selects through onSelect when no href is available", () => {
    const onSelect = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ wiki: en.wiki, common: en.common }}>
        <PageTree nodes={nodes} onSelect={onSelect} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("treeitem", { name: /Installation/ }));
    expect(onSelect).toHaveBeenCalledWith("install");
  });
});
