// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagramNode } from "@/components/wiki/editor/diagram-node";
import { SketchNode } from "@/components/wiki/editor/sketch-node";
import en from "@/messages/en.json";

const captured = vi.hoisted(() => ({ diagram: null as unknown, sketch: null as unknown }));

vi.mock("@tiptap/react", async (importOriginal) => {
  const original = await importOriginal<typeof import("@tiptap/react")>();
  return {
    ...original,
    NodeViewWrapper: ({ children }: { children: React.ReactNode }) => <div data-slot="node-view">{children}</div>,
    ReactNodeViewRenderer: (component: unknown) => component,
    useEditorState: () => true,
  };
});
vi.mock("@/components/tickets/diagram-block", () => ({ DiagramBlock: () => <div>Diagram block</div> }));
vi.mock("@/components/tickets/sketch-block", () => ({ SketchBlock: () => <div>Sketch block</div> }));
vi.mock("@/components/tickets/diagram-editor-frame", () => ({
  DiagramEditorFrame: ({ open }: { open: boolean }) => <div>{open ? "Diagram editor" : ""}</div>,
}));
vi.mock("@/components/tickets/sketch-editor-dialog", () => ({
  SketchEditorDialog: ({ open }: { open: boolean }) => <div>{open ? "Sketch editor" : ""}</div>,
}));

afterEach(() => cleanup());

const props = (editable: boolean, attachmentId: string) =>
  ({
    editor: { isEditable: editable },
    node: { attrs: { attachmentId, caption: "Note" } },
    updateAttributes: vi.fn(),
    deleteNode: vi.fn(),
    getPos: () => 0,
    extension: { storage: {} },
  }) as unknown as Record<string, unknown>;

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

describe("wiki editor node views", () => {
  it("renders diagram and sketch blocks for read mode", () => {
    const DiagramView = (DiagramNode as unknown as { config: { addNodeView?: () => unknown } }).config.addNodeView?.() as unknown as React.ComponentType<Record<string, unknown>>;
    const SketchView = (SketchNode as unknown as { config: { addNodeView?: () => unknown } }).config.addNodeView?.() as unknown as React.ComponentType<Record<string, unknown>>;
    expect(DiagramView).toBeTypeOf("function");
    expect(SketchView).toBeTypeOf("function");
    render(wrap(<DiagramView {...props(false, "att-1")} />));
    expect(screen.getByText("Diagram block")).toBeTruthy();
    cleanup();
    render(wrap(<SketchView {...props(false, "att-2")} />));
    expect(screen.getByText("Sketch block")).toBeTruthy();
  });

  it("opens the editor dialogs immediately for transient editable placeholders", () => {
    const DiagramView = (DiagramNode as unknown as { config: { addNodeView?: () => unknown } }).config.addNodeView?.() as unknown as React.ComponentType<Record<string, unknown>>;
    const SketchView = (SketchNode as unknown as { config: { addNodeView?: () => unknown } }).config.addNodeView?.() as unknown as React.ComponentType<Record<string, unknown>>;
    render(wrap(<DiagramView {...props(true, "")} />));
    expect(screen.getByText("Diagram editor")).toBeTruthy();
    cleanup();
    render(wrap(<SketchView {...props(true, "")} />));
    expect(screen.getByText("Sketch editor")).toBeTruthy();
    expect(captured.diagram).toBeNull();
  });
});
