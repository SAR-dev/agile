// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFileDrop, useTicketFileDrop } from "@/components/tickets/use-ticket-file-drop";

const state = vi.hoisted(() => ({ refresh: vi.fn(), add: vi.fn(), done: [] as unknown[] }));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => state.refresh }));
vi.mock("@/components/uploads/upload-queue", () => ({
  useUploadQueue: () => ({ add: state.add, done: state.done }),
}));
vi.mock("@/lib/attachments/upload-client", () => ({
  namedCopy: (file: File, name: string) => new File([file], name, { type: file.type }),
  screenshotFileName: (date: Date) => `shot-${date.getTime()}.png`,
}));

const file = (name: string, type = "image/png") => new File(["x"], name, { type });

beforeEach(() => {
  vi.clearAllMocks();
  state.done = [];
});
afterEach(() => cleanup());

const dragEvent = (types: string[], files: File[] = []) =>
  ({
    dataTransfer: { types, files },
    target: document.body,
    defaultPrevented: false,
    preventDefault: vi.fn(),
  }) as unknown as React.DragEvent;

describe("useFileDrop", () => {
  it("tracks nested drag enter/leave depth and dropActive", () => {
    const { result } = renderHook(() => useFileDrop({ ticketId: "t1" }));
    act(() => result.current.onDragEnter(dragEvent(["Files"])));
    expect(result.current.dropActive).toBe(true);
    act(() => result.current.onDragEnter(dragEvent(["Files"])));
    act(() => result.current.onDragLeave());
    expect(result.current.dropActive).toBe(true);
    act(() => result.current.onDragLeave());
    expect(result.current.dropActive).toBe(false);
  });

  it("ignores non-file drags and editor drop targets", () => {
    const { result } = renderHook(() => useFileDrop({ ticketId: "t1" }));
    act(() => result.current.onDragEnter(dragEvent(["text/plain"])));
    expect(result.current.dropActive).toBe(false);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    act(() => result.current.onDragEnter({ ...dragEvent(["Files"]), target: editor } as never));
    expect(result.current.dropActive).toBe(false);
  });

  it("adds dropped files unless a child already handled them or files land in the editor", () => {
    const { result } = renderHook(() => useTicketFileDrop("t1"));
    const event = dragEvent(["Files"], [file("a.png")]);
    act(() => result.current.onDrop(event));
    expect(state.add).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);

    const handled = dragEvent(["Files"], [file("b.png")]);
    handled.defaultPrevented = true;
    act(() => result.current.onDrop(handled));
    expect(state.add).toHaveBeenCalledTimes(1);

    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    act(() => result.current.onDrop({ ...dragEvent(["Files"], [file("c.png")]), target: editor } as never));
    expect(state.add).toHaveBeenCalledTimes(1);
  });

  it("refreshes once when a queued upload finishes", async () => {
    state.done = [{}];
    renderHook(() => useFileDrop({ ticketId: "t1" }));
    await waitFor(() => expect(state.refresh).toHaveBeenCalledTimes(1));
  });

  it("captures pasted images outside the editor as named screenshots", () => {
    renderHook(() => useFileDrop({ ticketId: "t1" }));
    const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, "clipboardData", { value: { files: [file("paste.png"), file("note.txt", "text/plain")] } });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(state.add).toHaveBeenCalledTimes(1);
    const added = state.add.mock.calls[0]?.[0] as File[];
    expect(added[0]?.name).toMatch(/^shot-\d+\.png$/);
  });

  it("leaves paste and drops alone when disabled", () => {
    renderHook(() => useFileDrop({ ticketId: "t1" }, false));
    const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, "clipboardData", { value: { files: [file("paste.png")] } });
    window.dispatchEvent(event);
    expect(state.add).not.toHaveBeenCalled();
  });
});
