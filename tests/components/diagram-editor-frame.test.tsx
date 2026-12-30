// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagramEditorFrame } from "@/components/tickets/diagram-editor-frame";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

const ORIGIN = "https://diagrams.test";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
});

const ui = (props: Partial<React.ComponentProps<typeof DiagramEditorFrame>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common }}>
      <DiagramEditorFrame open diagramsUrl={ORIGIN} onOpenChange={vi.fn()} onSave={vi.fn(async () => undefined)} {...props} />
    </NextIntlClientProvider>,
  );

function editorWindow(): { win: Window; post: ReturnType<typeof vi.fn> } {
  // The dialog portals out of the render root, so query the document.
  const iframe = document.querySelector("iframe") as HTMLIFrameElement;
  const post = vi.fn();
  const win = { postMessage: post } as unknown as Window;
  // jsdom leaves contentWindow null until the frame loads; the frame under test only posts to it.
  Object.defineProperty(iframe, "contentWindow", { configurable: true, value: win });
  return { win, post };
}

function send(win: Window, data: unknown, origin = ORIGIN) {
  const event = new MessageEvent("message", { data: typeof data === "string" ? data : JSON.stringify(data) });
  Object.defineProperties(event, { origin: { value: origin }, source: { value: win } });
  act(() => {
    window.dispatchEvent(event);
  });
}

const saveButton = () => screen.getByRole("button", { name: en.editor.diagramSave });

describe("DiagramEditorFrame", () => {
  it("shows the unconfigured alert when no diagrams URL is configured", () => {
    ui({ diagramsUrl: null });
    expect(screen.getByText(en.editor.diagramUnconfiguredTitle)).toBeTruthy();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the invalid-URL alert for a malformed configured URL", () => {
    ui({ diagramsUrl: "not a url" });
    expect(screen.getByText(en.editor.diagramInvalidTitle)).toBeTruthy();
  });

  it("ignores messages from another origin and enables Save after init", async () => {
    const {} = ui();
    const { win } = editorWindow();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    send(win, { event: "init" }, "https://evil.test");
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    send(win, { event: "init" });
    await waitFor(() => expect((saveButton() as HTMLButtonElement).disabled).toBe(false));
  });

  it("saves through the save-grace export and hands over an SVG file", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => undefined);
    const onOpenChange = vi.fn();
    const onCancel = vi.fn();
    { onSave, onOpenChange, onCancel }const {} = ui({ onSave, onOpenChange, onCancel });
    const { win, post } = editorWindow();
    send(win, { event: "init" });
    await act(async () => {
      fireEvent.click(saveButton());
    });
    // No save reply within the grace window: it falls back to exporting what it has.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    const exported = post.mock.calls.map((call) => JSON.parse(String(call[0])));
    expect(exported.some((msg) => msg.action === "export")).toBe(true);
    send(win, { event: "export", data: "<svg xmlns='http://www.w3.org/2000/svg'><rect/></svg>" });
    await act(async () => {});
    expect(onSave).toHaveBeenCalledTimes(1);
    const file = onSave.mock.calls[0]?.[0] as File;
    expect(file.name).toBe("diagram.svg");
    expect(file.type).toBe("image/svg+xml");
    vi.useRealTimers();
    expect(await file.text()).toContain("<svg");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("exports immediately when the editor answers save with autosave xml", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => undefined);
    { onSave }const {} = ui({ onSave });
    const { win, post } = editorWindow();
    send(win, { event: "init" });
    await act(async () => {
      fireEvent.click(saveButton());
    });
    send(win, { event: "autosave", xml: "<mxfile/>" });
    const exported = post.mock.calls.map((call) => JSON.parse(String(call[0])));
    expect(exported.some((msg) => msg.action === "export" && msg.xml === "<mxfile/>")).toBe(true);
  });

  it("keeps the overlay open and reports failure when onSave rejects", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => {
      throw new Error("upload failed");
    });
    const onOpenChange = vi.fn();
    { onSave, onOpenChange }const {} = ui({ onSave, onOpenChange });
    const { win } = editorWindow();
    send(win, { event: "init" });
    await act(async () => {
      fireEvent.click(saveButton());
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    send(win, { event: "export", data: "<svg xmlns='http://www.w3.org/2000/svg'></svg>" });
    await act(async () => {});
    expect(mocks.toastError).toHaveBeenCalledWith(en.editor.diagramSaveFailed);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("fails when the export never answers", async () => {
    vi.useFakeTimers();
    const {} = ui();
    const { win } = editorWindow();
    send(win, { event: "init" });
    await act(async () => {
      fireEvent.click(saveButton());
    });
    act(() => {
      vi.advanceTimersByTime(800 + 15_000);
    });
    expect(mocks.toastError).toHaveBeenCalledWith(en.editor.diagramLoadFailed);
  });

  it("closes through onCancel when the editor exits", () => {
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();
    { onCancel, onOpenChange }const {} = ui({ onCancel, onOpenChange });
    const { win } = editorWindow();
    send(win, { event: "init" });
    send(win, { event: "exit" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels through the Cancel button", async () => {
    const onCancel = vi.fn();
    ui({ onCancel });
    fireEvent.click(screen.getByRole("button", { name: en.editor.diagramCancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("fetchDiagramsUrl", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  const load = async (response: unknown) => {
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response),
    );
    const mod = await import("@/components/tickets/diagram-editor-frame");
    return mod.fetchDiagramsUrl();
  };

  it("returns the configured URL", async () => {
    await expect(load({ ok: true, json: async () => ({ url: "https://d.test" }) })).resolves.toBe("https://d.test");
  });

  it("returns null when unconfigured, not ok, or the request fails", async () => {
    await expect(load({ ok: true, json: async () => ({}) })).resolves.toBeNull();
    await expect(load({ ok: false, json: async () => ({ url: "https://d.test" }) })).resolves.toBeNull();
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const mod = await import("@/components/tickets/diagram-editor-frame");
    await expect(mod.fetchDiagramsUrl()).resolves.toBeNull();
  });
});
