// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SketchBlock } from "@/components/tickets/sketch-block";
import type { SketchCanvasProps } from "@/components/tickets/sketch-canvas";
import { SketchEditorDialog } from "@/components/tickets/sketch-editor-dialog";
import en from "@/messages/en.json";

/**
 * The real canvas is Excalidraw (a large package that needs a browser), so it is
 * replaced here by a stand-in that exposes the same props contract. What these
 * tests cover is the dialog around it: when Save is allowed, what is uploaded,
 * and when work is protected from being thrown away.
 */
const canvasProps: { current: SketchCanvasProps | null } = { current: null };
vi.mock("@/components/tickets/sketch-canvas", () => ({
  default: (props: SketchCanvasProps) => {
    canvasProps.current = props;
    const { onReady } = props;
    React.useEffect(() => {
      onReady({ exportFile: async () => new File(["<svg></svg>"], "sketch.svg", { type: "image/svg+xml" }) });
    }, [onReady]);
    return <div data-testid="canvas">{props.initialSvg ? "editing" : "blank"}</div>;
  },
}));

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common }}>
      {node}
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  canvasProps.current = null;
  toastError.mockReset();
});
afterEach(() => cleanup());

describe("SketchBlock", () => {
  it("shows the saved drawing with its caption and an Edit button", () => {
    const onEdit = vi.fn();
    const { container } = render(withIntl(<SketchBlock src="/api/attachments/a/download" caption="Release flow" onEdit={onEdit} />));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/attachments/a/download");
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Release flow");
    fireEvent.click(screen.getByRole("button", { name: "Edit sketch" }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("falls back to the default caption and hides Edit on a read-only surface", () => {
    render(withIntl(<SketchBlock src="/x" caption="  " />));
    expect(screen.getByText("Sketch")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit sketch" })).toBeNull();
  });

  it("shows the placeholder until the first save", () => {
    const { container } = render(withIntl(<SketchBlock src={null} />));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[data-slot="sketch-placeholder"]')?.textContent).toContain("double-click to draw");
  });

  it("replaces a broken image with a message", () => {
    const { container } = render(withIntl(<SketchBlock src="/missing.svg" />));
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("The sketch could not be loaded.")).toBeTruthy();
  });

  it("gives a re-saved sketch a fresh image after a failure", () => {
    const { container, rerender } = render(withIntl(<SketchBlock src="/old.svg" />));
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    rerender(withIntl(<SketchBlock src="/new.svg" />));
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/new.svg");
  });
});

describe("SketchEditorDialog", () => {
  function renderDialog(overrides: Partial<React.ComponentProps<typeof SketchEditorDialog>> = {}) {
    const onSave = vi.fn<(file: File) => Promise<void>>(overrides.onSave ?? (async () => undefined));
    const props = { open: true, onOpenChange: vi.fn(), onCancel: vi.fn(), ...overrides, onSave };
    render(withIntl(<SketchEditorDialog {...props} />));
    return props;
  }

  /** Let the lazily loaded canvas mount and report ready. */
  async function canvasReady() {
    await screen.findByTestId("canvas");
    await waitFor(() => expect(canvasProps.current).not.toBeNull());
  }

  it("opens a blank canvas for a new sketch, with Save disabled until something is drawn", async () => {
    renderDialog();
    await canvasReady();
    expect(screen.getByTestId("canvas").textContent).toBe("blank");
    expect((screen.getByRole("button", { name: "Save sketch" }) as HTMLButtonElement).disabled).toBe(true);
    React.act(() => canvasProps.current?.onStateChange({ empty: false, dirty: true }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Save sketch" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("hands the stored SVG to the canvas when editing an existing sketch", async () => {
    renderDialog({ initialSvg: "<svg></svg>" });
    await canvasReady();
    expect(screen.getByTestId("canvas").textContent).toBe("editing");
  });

  it("uploads the exported SVG on Save and closes without cancelling", async () => {
    const props = renderDialog();
    await canvasReady();
    React.act(() => canvasProps.current?.onStateChange({ empty: false, dirty: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Save sketch" }));
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    const file = props.onSave.mock.calls[0]?.[0] as File;
    expect(file.name).toBe("sketch.svg");
    expect(file.type).toBe("image/svg+xml");
    await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("stays open and reports the failure when the upload fails", async () => {
    const props = renderDialog({ onSave: vi.fn(async () => Promise.reject(new Error("upload failed"))) });
    await canvasReady();
    React.act(() => canvasProps.current?.onStateChange({ empty: false, dirty: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Save sketch" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Couldn't save the sketch. Please try again."));
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Save sketch" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("cancels straight away when nothing was changed", async () => {
    const props = renderDialog();
    await canvasReady();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("asks before discarding unsaved changes, and keeps them when told to keep editing", async () => {
    const props = renderDialog();
    await canvasReady();
    React.act(() => canvasProps.current?.onStateChange({ empty: false, dirty: true }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alert").textContent).toContain("Discard your changes");
    expect(props.onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("button", { name: "Save sketch" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("ignores Escape, which Excalidraw uses for its own tools", async () => {
    const props = renderDialog();
    await canvasReady();
    fireEvent.keyDown(screen.getByTestId("canvas"), { key: "Escape" });
    expect(props.onOpenChange).not.toHaveBeenCalled();
  });

  it("shows a message and no Save when the stored sketch cannot be read", async () => {
    renderDialog({ initialSvg: "<svg></svg>" });
    await canvasReady();
    React.act(() => canvasProps.current?.onLoadError());
    await waitFor(() => expect(screen.getByText(/Couldn't open this sketch for editing/)).toBeTruthy());
    expect((screen.getByRole("button", { name: "Save sketch" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
