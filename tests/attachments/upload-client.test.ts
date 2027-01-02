import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  namedCopy,
  screenshotFileName,
  startUpload,
  UPLOAD_UNREACHABLE,
  uploadFile,
  uploadTicketFile,
} from "@/lib/attachments/upload-client";

const mocks = vi.hoisted(() => ({ request: vi.fn(), confirm: vi.fn(), cancel: vi.fn(), xhrs: [] as FakeXhr[] }));

vi.mock("@/app/actions/attachments", () => ({
  requestUploadAction: (input: unknown) => mocks.request(input),
  confirmUploadAction: (input: unknown) => mocks.confirm(input),
  cancelUploadAction: (input: unknown) => mocks.cancel(input),
}));

class FakeXhr {
  static instances: FakeXhr[] = [];
  status = 200;
  upload = { onprogress: null as ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  headers: Record<string, string> = {};
  opened: { method: string; url: string } | null = null;
  aborted = false;
  constructor() {
    FakeXhr.instances.push(this);
    mocks.xhrs.push(this);
  }
  open(method: string, url: string) {
    this.opened = { method, url };
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  send(_body: unknown) {
    queueMicrotask(() => this.onload?.());
  }
  abort() {
    this.aborted = true;
    queueMicrotask(() => this.onabort?.());
  }
  progress(loaded: number, total: number, lengthComputable = true) {
    this.upload.onprogress?.({ lengthComputable, loaded, total });
  }
  respond(status: number) {
    this.status = status;
    this.onload?.();
  }
  fail() {
    this.onerror?.();
  }
}

const view = { id: "a1", name: "chart.png", sizeBytes: 4, mimeType: "image/png", kind: "image" } as never;
const file = new File(["abcd"], "chart.png", { type: "image/png" });

beforeEach(() => {
  vi.clearAllMocks();
  FakeXhr.instances = [];
  mocks.xhrs = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  mocks.request.mockResolvedValue({
    ok: true,
    data: { attachmentId: "a1", uploadUrl: "https://put.test/one", contentType: "image/png" },
  });
  mocks.confirm.mockResolvedValue({ ok: true, data: view });
  mocks.cancel.mockResolvedValue({ ok: true, data: {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("upload-client helpers", () => {
  it("formats a stable dated screenshot name", () => {
    expect(screenshotFileName(new Date(2026, 0, 3, 9, 7))).toBe("screenshot-2026-01-03-0907.png");
  });

  it("wraps only nameless files", () => {
    const named = new File(["x"], "existing.png", { type: "image/png" });
    expect(namedCopy(named, "fallback.png")).toBe(named);
    const nameless = new File(["x"], "", { type: "image/png" });
    expect(namedCopy(nameless, "fallback.png").name).toBe("fallback.png");
  });
});

describe("startUpload", () => {
  it("requests, PUTs with progress, and confirms", async () => {
    const progress = vi.fn();
    const handle = startUpload({ pageId: "p1" }, file, progress);
    await Promise.resolve();
    const xhr = FakeXhr.instances[0] as FakeXhr | undefined;
    expect(xhr?.opened).toEqual({ method: "PUT", url: "https://put.test/one" });
    expect(xhr?.headers["Content-Type"]).toBe("image/png");
    xhr?.progress(50, 100);
    xhr?.progress(200, 100);
    expect(progress.mock.calls).toEqual([[50], [100]]);
    await expect(handle.promise).resolves.toEqual(view);
    expect(mocks.request).toHaveBeenCalledWith({
      pageId: "p1",
      context: "wiki",
      filename: "chart.png",
      sizeBytes: 4,
      mimeType: "image/png",
    });
    expect(mocks.confirm).toHaveBeenCalledWith({ attachmentId: "a1" });
  });

  it("defaults ticket context and uploadTicketFile passes it explicitly", async () => {
    await expect(uploadTicketFile("t1", file, undefined, "comment")).resolves.toEqual(view);
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ ticketId: "t1", context: "comment" }));
    await expect(uploadFile({ meetingId: "m1" }, file)).resolves.toEqual(view);
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ meetingId: "m1", context: "ticket" }));
  });

  it("uses application/octet-stream when the file type is empty", async () => {
    const noType = new File(["x"], "blob", { type: "" });
    await expect(uploadFile({ ticketId: "t1" }, noType)).resolves.toEqual(view);
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ mimeType: "application/octet-stream" }));
  });

  it("aborts an in-flight PUT and cancels the pending row", async () => {
    class HangingXhr extends FakeXhr {
      override send() {
        // Never resolves on its own; abort drives the failure path.
      }
    }
    vi.stubGlobal("XMLHttpRequest", HangingXhr);
    const handle = startUpload({ ticketId: "t1" }, file);
    await Promise.resolve();
    handle.abort();
    await expect(handle.promise).rejects.toMatchObject({ name: "AbortError" });
    expect(mocks.cancel).toHaveBeenCalledWith({ attachmentId: "a1" });
  });

  it("cancels and reports HTTP errors", async () => {
    class FailingXhr extends FakeXhr {
      override send() {
        queueMicrotask(() => this.respond(500));
      }
    }
    vi.stubGlobal("XMLHttpRequest", FailingXhr);
    await expect(uploadFile({ ticketId: "t1" }, file)).rejects.toThrow("Upload failed (HTTP 500)");
    expect(mocks.cancel).toHaveBeenCalledWith({ attachmentId: "a1" });
  });

  it("cancels and reports network errors", async () => {
    class ErrorXhr extends FakeXhr {
      override send() {
        queueMicrotask(() => this.fail());
      }
    }
    vi.stubGlobal("XMLHttpRequest", ErrorXhr);
    await expect(uploadFile({ ticketId: "t1" }, file)).rejects.toThrow(UPLOAD_UNREACHABLE);
    expect(mocks.cancel).toHaveBeenCalledWith({ attachmentId: "a1" });
  });

  it("throws the request error without attempting a PUT", async () => {
    mocks.request.mockResolvedValueOnce({ ok: false, error: { message: "Quota full" } });
    await expect(uploadFile({ ticketId: "t1" }, file)).rejects.toThrow("Quota full");
    expect(FakeXhr.instances).toHaveLength(0);
  });

  it("throws the confirm error", async () => {
    mocks.confirm.mockResolvedValueOnce({ ok: false, error: { message: "Virus detected" } });
    await expect(uploadFile({ ticketId: "t1" }, file)).rejects.toThrow("Virus detected");
  });
});
