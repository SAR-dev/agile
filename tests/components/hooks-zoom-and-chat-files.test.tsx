// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, useTimelineZoom } from "@/components/day-plan/use-timeline-zoom";
import { useChatFiles } from "@/components/projects/use-chat-files";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  request: vi.fn(async (_input?: unknown) => ({ ok: true, data: { fileId: "f1", uploadUrl: "https://upload.test/f1", contentType: "text/plain" } })),
  confirm: vi.fn(async (_input?: unknown) => ({ ok: true, data: { id: "f1" } })),
  remove: vi.fn(async (_input?: unknown) => ({ ok: true, data: null })),
}));

vi.mock("@/app/actions/project-chat", () => ({
  requestChatFileAction: (input: unknown) => mocks.request(input),
  confirmChatFileAction: (input: unknown) => mocks.confirm(input),
  removeChatFileAction: (input: unknown) => mocks.remove(input),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("useTimelineZoom", () => {
  it("zooms in/out, fits, remembers the zoom and handles wheel/drag gestures", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "scrollWidth", { value: 1200, configurable: true });
    Object.defineProperty(box, "clientWidth", { value: 600, configurable: true });
    box.getBoundingClientRect = () => ({ left: 100, width: 600 }) as DOMRect;
    document.body.appendChild(box);

    const { result } = renderHook(() => useTimelineZoom(160));
    act(() => result.current.ref(box));
    expect(result.current.zoom).toBe(MIN_ZOOM);

    act(() => result.current.zoomIn());
    expect(result.current.zoom).toBeGreaterThan(MIN_ZOOM);
    expect(Number(window.localStorage.getItem("day-plan.timeline-zoom"))).toBe(result.current.zoom);

    act(() => result.current.zoomOut());
    expect(result.current.zoom).toBe(MIN_ZOOM);

    act(() => result.current.zoomIn());
    act(() => result.current.fit());
    expect(result.current.zoom).toBe(MIN_ZOOM);

    act(() => {
      const wheel = new WheelEvent("wheel", { ctrlKey: true, deltaY: -20, clientX: 300, cancelable: true });
      box.dispatchEvent(wheel);
    });
    expect(result.current.zoom).toBeGreaterThan(MIN_ZOOM);

    act(() => {
      result.current.dragProps.onPointerDown({
        pointerType: "mouse",
        button: 0,
        clientX: 300,
        pointerId: 1,
        currentTarget: box,
        preventDefault: vi.fn(),
      } as never);
      result.current.dragProps.onPointerMove({ clientX: 400 } as never);
      (result.current.dragProps.onPointerUp as () => void)();
    });
    expect(result.current.zoom).toBeGreaterThan(MIN_ZOOM);
    expect(result.current.zoom).toBeLessThanOrEqual(MAX_ZOOM);
    box.remove();
  });
});

describe("useChatFiles", () => {
  const wrap = ({ children }: { children: React.ReactNode }) => (
    <NextIntlClientProvider locale="en" messages={en}>
      {children}
    </NextIntlClientProvider>
  );

  it("uploads, tracks and removes composer files", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input?: unknown) => ({ ok: true })),
    );
    const { result } = renderHook(() => useChatFiles("demo"), { wrapper: wrap });
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });

    await act(async () => {
      result.current.addFiles({ projectKey: "ENG", uploads: { pdf: true, images: true } }, "chat-1", [file]);
      await Promise.resolve();
    });
    expect(result.current.filesByChat["chat-1"]).toMatchObject([{ name: "notes.txt", id: "f1" }]);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.removeFile("ENG", "chat-1", result.current.filesByChat["chat-1"]?.[0] as never);
      await Promise.resolve();
    });
    expect(result.current.filesByChat["chat-1"]).toEqual([]);
    expect(mocks.remove).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.addFiles({ projectKey: "ENG", uploads: { pdf: true, images: true } }, "chat-1", [file]);
      result.current.clearFiles("chat-1");
      await Promise.resolve();
    });
    expect(result.current.filesByChat["chat-1"]).toEqual([]);
    vi.unstubAllGlobals();
  });
});
