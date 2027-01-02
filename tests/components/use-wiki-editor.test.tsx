// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ toastError: vi.fn(), uploadAndInsertVideos: vi.fn(), uploadAndInsertAudio: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/components/wiki/editor/video-node", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/wiki/editor/video-node")>();
  return { ...actual, uploadAndInsertVideos: (...args: unknown[]) => mocks.uploadAndInsertVideos(...args) };
});
vi.mock("@/components/wiki/editor/audio-node", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/wiki/editor/audio-node")>();
  return { ...actual, uploadAndInsertAudio: (...args: unknown[]) => mocks.uploadAndInsertAudio(...args) };
});

beforeAll(() => {
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});
afterEach(() => cleanup());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

const file = (name: string, type: string) => new File(["data"], name, { type });

const clipboard = (files: File[], text = "") =>
  ({
    clipboardData: {
      files,
      getData: () => text,
    },
    preventDefault: vi.fn(),
  }) as unknown as ClipboardEvent;

const drop = (files: File[]) =>
  ({
    dataTransfer: { files },
    preventDefault: vi.fn(),
  }) as unknown as DragEvent;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.uploadAndInsertVideos.mockResolvedValue(undefined);
  mocks.uploadAndInsertAudio.mockResolvedValue(undefined);
});

describe("useWikiEditor", () => {
  it("creates an editor and reports updates", async () => {
    const onChange = vi.fn();
    const onReady = vi.fn();
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Initial</p>", onChange, onReady }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(onReady).toHaveBeenCalledTimes(1);
    await act(async () => {
      result.current!.commands.insertContent(" more");
    });
    expect(onChange).toHaveBeenCalled();
  });

  it("calls onSave on Ctrl+Enter", async () => {
    const onSave = vi.fn();
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onSave }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const view = result.current!.view;
    const event = new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true });
    view.dom.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("uploads a pasted image and inserts it", async () => {
    const onUploadImage = vi.fn(async () => "/api/attachments/00000000-0000-4000-a000-000000000001/download");
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const event = clipboard([file("shot.png", "image/png")]);
    const handled = (
      result.current!.options.editorProps.handlePaste as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined
    )?.(result.current!.view, event, undefined);
    expect(handled).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current!.getJSON().content?.some((node) => node.type === "image")).toBe(true));
  });

  it("routes pasted videos and audio to their uploaders", async () => {
    const onUploadImage = vi.fn(async () => "/api/attachments/00000000-0000-4000-a000-000000000001/download");
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const event = clipboard([file("clip.webm", "video/webm"), file("voice.mp3", "audio/mpeg")]);
    (result.current!.options.editorProps.handlePaste as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
      result.current!.view,
      event,
      undefined,
    );
    await waitFor(() => expect(mocks.uploadAndInsertVideos).toHaveBeenCalledTimes(1));
    expect(mocks.uploadAndInsertAudio).toHaveBeenCalledTimes(1);
  });

  it("claims media drops but ignores non-media files", async () => {
    const onUploadImage = vi.fn(async () => null);
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const textEvent = drop([file("notes.txt", "text/plain")]);
    expect(
      (result.current!.options.editorProps.handleDrop as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
        result.current!.view,
        textEvent,
        undefined,
      ),
    ).toBeFalsy();
    const imageEvent = drop([file("shot.png", "image/png")]);
    expect(
      (result.current!.options.editorProps.handleDrop as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
        result.current!.view,
        imageEvent,
        undefined,
      ),
    ).toBe(true);
    await waitFor(() => expect(onUploadImage).toHaveBeenCalledTimes(1));
  });

  it("reports image upload errors without inserting", async () => {
    const onUploadImage = vi.fn(async () => {
      throw new Error("Quota exceeded");
    });
    const { result } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onUploadImage }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const event = clipboard([file("shot.png", "image/png")]);
    (result.current!.options.editorProps.handlePaste as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
      result.current!.view,
      event,
      undefined,
    );
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Quota exceeded"));
  });

  it("fetches a link embed on bare URL paste and falls back on null", async () => {
    const onPasteUrl = vi.fn(async (url: string) =>
      url.includes("good") ? { url, title: "Good page", description: "Summary", image: null } : null,
    );
    const { result, rerender } = renderHook(() => useWikiEditor({ content: "<p>Doc</p>", onPasteUrl }), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    const event = clipboard([], "https://example.test/good");
    expect(
      (result.current!.options.editorProps.handlePaste as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
        result.current!.view,
        event,
        undefined,
      ),
    ).toBe(true);
    await waitFor(() => expect(result.current!.getJSON().content?.some((node) => node.type === "linkEmbed")).toBe(true));

    await act(async () => {
      result.current!.commands.focus("end");
      result.current!.commands.setTextSelection(result.current!.state.doc.content.size);
    });
    const fallback = clipboard([], "https://example.test/plain");
    expect(
      (result.current!.options.editorProps.handlePaste as ((view: unknown, event: unknown, slice: unknown) => boolean) | undefined)?.(
        result.current!.view,
        fallback,
        undefined,
      ),
    ).toBe(true);
    await waitFor(() => expect(result.current!.getText()).toContain("https://example.test/plain"));
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <div />
      </NextIntlClientProvider>,
    );
  });

  it("follows a changed stored document unless paused", async () => {
    const { result, rerender } = renderHook(({ content, pauseContentSync }) => useWikiEditor({ content, pauseContentSync }), {
      initialProps: { content: "<p>First</p>", pauseContentSync: false },
      wrapper,
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    rerender({ content: "<p>Second</p>", pauseContentSync: true });
    await act(async () => {});
    expect(result.current!.getText()).toBe("First");
    rerender({ content: "<p>Third</p>", pauseContentSync: false });
    await waitFor(() => expect(result.current!.getText()).toBe("Third"));
  });

  it("toggles editable without firing a phantom update", async () => {
    const onChange = vi.fn();
    const { result, rerender } = renderHook(({ editable }) => useWikiEditor({ content: "<p>Doc</p>", editable, onChange }), {
      initialProps: { editable: true },
      wrapper,
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    onChange.mockClear();
    rerender({ editable: true });
    await act(async () => {});
    expect(onChange).not.toHaveBeenCalled();
    rerender({ editable: false });
    await act(async () => {});
    expect(result.current!.isEditable).toBe(false);
  });
});
