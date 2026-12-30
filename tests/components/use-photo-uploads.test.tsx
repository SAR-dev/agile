// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePhotoUploads } from "@/components/feedback/use-photo-uploads";
import { formatBytes } from "@/lib/format/bytes";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(),
  fetch: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/feedback", () => ({
  requestFeedbackPhotoAction: (input: unknown) => mocks.request(input),
  confirmFeedbackPhotoAction: (input: unknown) => mocks.confirm(input),
  cancelFeedbackPhotoAction: (input: unknown) => mocks.cancel(input),
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

const file = (name: string, type: string, size = 4) => new File([new Blob(["x".repeat(size)])], name, { type });

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ feedback: en.feedback }}>
    {children}
  </NextIntlClientProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.request.mockReset();
  mocks.confirm.mockReset();
  mocks.request.mockResolvedValue({
    ok: true,
    data: { photoId: "p1", uploadUrl: "https://up.test/put", method: "PUT", contentType: "image/png" },
  });
  mocks.fetch.mockResolvedValue({ ok: true });
  mocks.confirm.mockResolvedValue({ ok: true, data: { thumbUrl: "/thumb/p1" } });
  mocks.cancel.mockResolvedValue({ ok: true, data: {} });
  vi.stubGlobal("fetch", mocks.fetch);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("usePhotoUploads", () => {
  it("uploads a picked photo end to end and exposes its id", async () => {
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("shot.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.ids).toEqual(["p1"]));
    expect(result.current.photos[0]?.thumbUrl).toBe("/thumb/p1");
    expect(result.current.uploading).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledWith("https://up.test/put", expect.objectContaining({ method: "PUT" }));
  });

  it("rejects wrong types, oversize files and extras past the limit", async () => {
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 1, maxBytes: 10 }), { wrapper });
    await act(async () => {
      result.current.add([file("a.bmp", "image/bmp"), file("big.png", "image/png", 20)]);
    });
    expect(mocks.toastError).toHaveBeenCalledWith(en.feedback.wrongType.replace("{name}", "a.bmp"));
    expect(mocks.toastError).toHaveBeenCalledWith(en.feedback.tooBig.replace("{name}", "big.png").replace("{size}", formatBytes(10)));
    expect(result.current.photos).toHaveLength(0);

    await act(async () => {
      result.current.add([file("one.png", "image/png"), file("two.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.photos).toHaveLength(1));
    expect(mocks.toastError).toHaveBeenCalledWith(en.feedback.tooMany.replace("{max}", "1"));
  });

  it("drops a photo whose upload fails and discards the server copy", async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: false });
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("bad.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.photos).toHaveLength(0));
    expect(mocks.cancel).toHaveBeenCalledWith({ photoId: "p1" });
    expect(mocks.toastError).toHaveBeenCalledWith(en.feedback.uploadFailed.replace("{name}", "bad.png"));
  });

  it("reports a refused upload request with the server message", async () => {
    mocks.request.mockResolvedValueOnce({ ok: false, error: { message: "Quota" } });
    mocks.request.mockResolvedValueOnce({
      ok: true,
      data: { photoId: "p2", uploadUrl: "https://up.test/put", method: "PUT", contentType: "image/png" },
    });
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("no.png", "image/png")]);
    });
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Quota"));
    expect(result.current.photos).toHaveLength(0);
  });

  it("removes a finished photo and cancels its server copy", async () => {
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("gone.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.ids).toEqual(["p1"]));
    await act(async () => {
      result.current.remove(result.current.photos[0] as never);
    });
    expect(result.current.photos).toHaveLength(0);
    expect(mocks.cancel).toHaveBeenCalledWith({ photoId: "p1" });
  });

  it("cancels every remaining photo and releases them all on cancel", async () => {
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("x.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.ids).toEqual(["p1"]));
    await act(async () => {
      result.current.cancel();
    });
    expect(result.current.photos).toHaveLength(0);
    expect(mocks.cancel).toHaveBeenCalledWith({ photoId: "p1" });
  });

  it("release forgets photos without cancelling them", async () => {
    const { result } = renderHook(() => usePhotoUploads({ maxFiles: 3, maxBytes: 10_000 }), { wrapper });
    await act(async () => {
      result.current.add([file("keep.png", "image/png")]);
    });
    await waitFor(() => expect(result.current.ids).toEqual(["p1"]));
    vi.clearAllMocks();
    await act(async () => {
      result.current.release();
    });
    expect(result.current.photos).toHaveLength(0);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
});
