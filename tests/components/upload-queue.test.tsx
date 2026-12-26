// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const { startUpload, UPLOAD_UNREACHABLE } = vi.hoisted(() => ({
  startUpload: vi.fn(),
  // Mirrors lib/attachments/upload-client.ts so describe() maps it to the localized message.
  UPLOAD_UNREACHABLE: "The upload could not reach the server",
}));

// startUpload drives an XHR in the browser; a controlled promise lets tests
// drive progress, completion, failure and abort without a network or sleeps.
vi.mock("@/lib/attachments/upload-client", () => ({ startUpload, UPLOAD_UNREACHABLE }));

import { UploadList, useUploadQueue, useValidateFile } from "@/components/uploads/upload-queue";
import type { AttachmentView } from "@/lib/attachments/types";
import type { UploadHandle, UploadParent } from "@/lib/attachments/upload-client";
import { ABSOLUTE_MAX_FILE_SIZE_BYTES } from "@/lib/images/context";

type PendingUpload = {
  parent: UploadParent;
  file: File;
  onProgress?: (percent: number) => void;
  resolve: (attachment: AttachmentView) => void;
  reject: (error: unknown) => void;
  abort: Mock<() => void>;
};

let uploads: PendingUpload[] = [];

function uploadAt(index: number): PendingUpload {
  const upload = uploads[index];
  if (!upload) throw new Error(`Expected startUpload call #${index + 1}`);
  return upload;
}

function attachmentFor(file: File): AttachmentView {
  return {
    id: `att-${file.name}`,
    name: file.name,
    sizeBytes: file.size,
    mimeType: file.type || "application/octet-stream",
    kind: file.type.startsWith("image/") ? "image" : "file",
    downloadUrl: `/api/attachments/${encodeURIComponent(file.name)}/download`,
    uploadedBy: { id: "u-ada", name: "Ada" },
    createdAt: "2026-12-25T10:00:00Z",
  };
}

/** Define size on a tiny File so 1 GB tests stay fast and memory-safe. */
function makeFile(name: string, size = 1024, type = "text/plain"): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function QueueBody({ parent }: { parent: UploadParent | null }) {
  const queue = useUploadQueue(parent);
  return (
    <div>
      <input
        type="file"
        multiple
        aria-label="Choose attachments"
        onChange={(event) => {
          if (event.target.files) queue.add(event.target.files);
          event.target.value = "";
        }}
      />
      <button type="button" onClick={() => queue.add([makeFile("pasted-screenshot.png", 4096, "image/png")])}>
        Add pasted image
      </button>
      <button type="button" onClick={() => queue.reset()}>
        Reset queue
      </button>
      <span data-testid="uploading">{String(queue.uploading)}</span>
      <span data-testid="done-count">{queue.done.length}</span>
      <span data-testid="done-names">{queue.done.map((item) => item.name).join(",")}</span>
      <span data-testid="statuses">{queue.items.map((item) => `${item.file.name}:${item.status}:${item.progress}`).join("|")}</span>
      <UploadList items={queue.items} onCancel={queue.cancel} onRetry={queue.retry} onRemove={queue.remove} />
    </div>
  );
}

function renderQueue(parent: UploadParent | null = { ticketId: "t-1" }, locale: "en" | "ja" = "en") {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
      <QueueBody parent={parent} />
    </NextIntlClientProvider>,
  );
}

const chooseFiles = (...files: File[]) => fireEvent.change(screen.getByLabelText("Choose attachments"), { target: { files } });

const rows = () => screen.getAllByRole("listitem");
const uploadingFlag = () => screen.getByTestId("uploading").textContent;

beforeAll(() => {
  // jsdom has no object URLs; UploadThumb previews image files with one.
  URL.createObjectURL = vi.fn(() => "blob:mock-upload");
  URL.revokeObjectURL = vi.fn();
});

beforeEach(() => {
  vi.clearAllMocks();
  uploads = [];
  startUpload.mockImplementation((parent: UploadParent, file: File, onProgress?: (percent: number) => void): UploadHandle => {
    let resolve!: (attachment: AttachmentView) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<AttachmentView>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const record: PendingUpload = {
      parent,
      file,
      onProgress,
      resolve,
      reject,
      abort: vi.fn<() => void>(() => {
        reject(new DOMException("Upload canceled", "AbortError"));
      }),
    };
    uploads.push(record);
    return { promise, abort: () => record.abort() };
  });
});

afterEach(() => cleanup());

function ValidateProbe({ onReady }: { onReady: (fn: (file: File) => string | null) => void }) {
  const validate = useValidateFile();
  React.useEffect(() => onReady(validate), [validate, onReady]);
  return null;
}

describe("UploadList / useUploadQueue", () => {
  it("is hidden when empty and shows filename, size and live progress while uploading", () => {
    renderQueue();
    expect(screen.queryByRole("list")).toBeNull();

    const file = makeFile("architecture.png", 2048, "image/png");
    chooseFiles(file);

    const row = rows();
    expect(row).toHaveLength(1);
    expect(within(row[0] as HTMLElement).getByText("architecture.png")).toBeTruthy();
    expect(within(row[0] as HTMLElement).getByText("2 KB")).toBeTruthy();
    expect(within(row[0] as HTMLElement).getByRole("button", { name: en.common.cancel })).toBeTruthy();
    expect(URL.createObjectURL).toHaveBeenCalledWith(file);

    const progressbar = screen.getByRole("progressbar");
    expect(progressbar.getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByText("0%")).toBeTruthy();
    expect(uploadingFlag()).toBe("true");
    expect(startUpload).toHaveBeenCalledTimes(1);
    expect(startUpload).toHaveBeenCalledWith({ ticketId: "t-1" }, file, expect.any(Function));

    act(() => {
      uploadAt(0).onProgress?.(42);
    });
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("42");
    expect(screen.getByText("42%")).toBeTruthy();

    act(() => {
      uploadAt(0).onProgress?.(100);
    });
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("marks a finished upload as uploaded, exposes the attachment and lets the user remove it", async () => {
    renderQueue();
    const file = makeFile("notes.txt", 512);
    chooseFiles(file);

    const first = uploadAt(0);
    await act(async () => {
      first.resolve(attachmentFor(file));
    });

    expect(screen.getByText(en.uploads.uploaded)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button", { name: en.common.cancel })).toBeNull();
    expect(screen.getByTestId("done-count").textContent).toBe("1");
    expect(screen.getByTestId("done-names").textContent).toBe("notes.txt");
    expect(uploadingFlag()).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: `Remove ${file.name}` }));
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByTestId("done-count").textContent).toBe("0");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("releases the preview object URL when an image row is removed", async () => {
    renderQueue();
    fireEvent.click(screen.getByRole("button", { name: "Add pasted image" }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ name: "pasted-screenshot.png" }));

    const first = uploadAt(0);
    await act(async () => {
      first.resolve(attachmentFor(first.file));
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove pasted-screenshot.png" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-upload");
  });

  it("surfaces a server error as an alert and retries the same file without re-selecting it", async () => {
    renderQueue();
    const file = makeFile("report.pdf", 4096, "application/pdf");
    chooseFiles(file);

    await act(async () => {
      uploadAt(0).reject(new Error("Workspace storage quota exceeded"));
    });

    expect(screen.getByRole("alert").textContent).toBe("Workspace storage quota exceeded");
    expect(within(rows()[0] as HTMLElement).getByRole("button", { name: en.common.retry })).toBeTruthy();
    expect(within(rows()[0] as HTMLElement).getByRole("button", { name: `Remove ${file.name}` })).toBeTruthy();
    expect(uploadingFlag()).toBe("false");
    expect(screen.getByTestId("done-count").textContent).toBe("0");

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: en.common.retry }));
    expect(startUpload).toHaveBeenCalledTimes(2);
    expect(startUpload.mock.calls[1]?.[1]).toBe(file);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(uploadingFlag()).toBe("true");

    const retryUpload = uploadAt(1);
    await act(async () => {
      retryUpload.resolve(attachmentFor(file));
    });
    expect(screen.getByText(en.uploads.uploaded)).toBeTruthy();
    expect(screen.getByTestId("done-count").textContent).toBe("1");
  });

  it("translates an unreachable server and non-Error failures into friendly messages", async () => {
    renderQueue();
    chooseFiles(makeFile("a.txt", 128), makeFile("b.txt", 128));

    await act(async () => {
      uploadAt(0).reject(new Error(UPLOAD_UNREACHABLE));
    });
    expect(screen.getAllByRole("alert")[0]?.textContent).toBe(en.uploads.unreachable);

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: en.common.retry }));
    expect(startUpload).toHaveBeenCalledTimes(3);
    await act(async () => {
      uploadAt(2).reject("unexpected string failure");
    });
    expect(screen.getAllByRole("alert")[0]?.textContent).toBe(en.uploads.uploadFailed);
  });

  it("cancels an in-flight upload, removes its row and starts the next queued file", async () => {
    renderQueue();
    chooseFiles(makeFile("first.txt", 128), makeFile("second.txt", 128), makeFile("third.txt", 128), makeFile("queued.txt", 128));
    expect(startUpload).toHaveBeenCalledTimes(3);

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: en.common.cancel }));
    expect(uploadAt(0).abort).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(3);
    expect(screen.queryByText("first.txt")).toBeNull();

    // The abort settles on a microtask, freeing a slot for the fourth file.
    await waitFor(() => expect(startUpload).toHaveBeenCalledTimes(4));
    expect(uploadAt(3).file.name).toBe("queued.txt");
    expect(screen.getByText("queued.txt")).toBeTruthy();
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops a still-queued row without making an upload request", () => {
    renderQueue();
    chooseFiles(makeFile("first.txt", 128), makeFile("second.txt", 128), makeFile("third.txt", 128), makeFile("queued.txt", 128));
    expect(startUpload).toHaveBeenCalledTimes(3);

    const queuedRow = rows().find((row) => within(row).queryByText("queued.txt"));
    fireEvent.click(within(queuedRow as HTMLElement).getByRole("button", { name: en.common.cancel }));
    expect(startUpload).toHaveBeenCalledTimes(3);
    expect(screen.queryByText("queued.txt")).toBeNull();
    expect(rows()).toHaveLength(3);
  });

  it("runs three uploads at a time and pumps the queue as slots free up", async () => {
    renderQueue();
    const files = Array.from({ length: 5 }, (_, index) => makeFile(`file-${index + 1}.txt`, 256));
    chooseFiles(...files);

    expect(startUpload).toHaveBeenCalledTimes(3);
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: en.common.cancel })).toHaveLength(5);
    expect(screen.getByTestId("statuses").textContent).toContain("file-4.txt:queued:0|file-5.txt:queued:0");

    await act(async () => {
      uploadAt(0).resolve(attachmentFor(files[0] as File));
    });
    await waitFor(() => expect(startUpload).toHaveBeenCalledTimes(4));
    expect(screen.getByTestId("done-count").textContent).toBe("1");

    await act(async () => {
      uploadAt(1).resolve(attachmentFor(files[1] as File));
    });
    await waitFor(() => expect(startUpload).toHaveBeenCalledTimes(5));
    expect(screen.getByTestId("done-count").textContent).toBe("2");

    await act(async () => {
      for (const index of [2, 3, 4]) {
        const upload = uploadAt(index);
        upload.resolve(attachmentFor(upload.file));
      }
    });
    await waitFor(() => expect(screen.getByTestId("done-count").textContent).toBe("5"));
    expect(uploadingFlag()).toBe("false");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("rejects empty, oversized and blocked files before any upload request", () => {
    renderQueue();
    chooseFiles(
      makeFile("empty.txt", 0),
      makeFile("huge.zip", ABSOLUTE_MAX_FILE_SIZE_BYTES + 1, "application/zip"),
      makeFile("setup.EXE", 512, "application/octet-stream"),
      makeFile("notes.txt", 512),
    );

    expect(startUpload).toHaveBeenCalledTimes(1);
    expect(startUpload.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ name: "notes.txt" }));
    const alerts = screen.getAllByRole("alert").map((node) => node.textContent ?? "");
    expect(alerts.some((text) => text.includes("empty.txt") && text.includes("is empty"))).toBe(true);
    expect(alerts.some((text) => text.includes("huge.zip") && text.includes("1024 MB"))).toBe(true);
    expect(alerts.some((text) => text.includes("setup.EXE") && text.includes("not an allowed file type"))).toBe(true);
    expect(screen.getByTestId("statuses").textContent).toContain("notes.txt:uploading:0");
  });

  it("explains missing ticket context without starting an upload", () => {
    renderQueue(null);
    chooseFiles(makeFile("photo.png", 1024, "image/png"));

    expect(startUpload).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(en.uploads.needTicketContext);
    expect(uploadingFlag()).toBe("false");
  });

  it("resets the queue and aborts in-flight uploads", async () => {
    renderQueue();
    chooseFiles(makeFile("one.txt", 128), makeFile("two.txt", 128), makeFile("three.txt", 128));
    expect(startUpload).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByRole("button", { name: "Reset queue" }));
    expect(screen.queryByRole("list")).toBeNull();
    expect(uploadingFlag()).toBe("false");
    expect(screen.getByTestId("statuses").textContent).toBe("");
    expect(uploadAt(0).abort).toHaveBeenCalledTimes(1);
    expect(uploadAt(1).abort).toHaveBeenCalledTimes(1);
    expect(uploadAt(2).abort).toHaveBeenCalledTimes(1);

    await act(async () => {
      uploadAt(0).reject(new DOMException("Upload canceled", "AbortError"));
      uploadAt(1).reject(new DOMException("Upload canceled", "AbortError"));
    });
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("keeps a long filename readable in the row and the remove label", async () => {
    const longName = `${"very-long-attachment-name-".repeat(5)}final-report.pdf`;
    renderQueue();
    chooseFiles(makeFile(longName, 4096, "application/pdf"));
    expect(screen.getByText(longName)).toBeTruthy();
    expect(within(rows()[0] as HTMLElement).getByText("4 KB")).toBeTruthy();
    await act(async () => {
      uploadAt(0).resolve(attachmentFor(uploadAt(0).file));
    });
    expect(screen.getByRole("button", { name: `Remove ${longName}` })).toBeTruthy();
  });

  it("localizes validation and actions for Japanese filenames", () => {
    const name = "設計仕様書_2026年12月25日_最終版.EXE";
    renderQueue({ ticketId: "t-1" }, "ja");
    chooseFiles(makeFile(name, 512, "application/octet-stream"));

    const row = rows()[0] as HTMLElement;
    expect(within(row).getByText(name)).toBeTruthy();
    expect(within(row).getByRole("alert").textContent).toContain(ja.uploads.blockedType.replace("{name}", name));
    expect(within(row).getByRole("button", { name: ja.common.retry })).toBeTruthy();
    expect(within(row).getByRole("button", { name: `${name}を削除` })).toBeTruthy();
    expect(startUpload).not.toHaveBeenCalled();
  });

  it("validates allowed extensions case-insensitively", () => {
    renderQueue();
    chooseFiles(makeFile("archive.ZIP", 512), makeFile("README", 128), makeFile("script.ps1", 128));

    // ZIP and an extensionless file are allowed; .ps1 is blocked regardless of case.
    expect(startUpload).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("alert").textContent).toContain("script.ps1");
  });

  it("useValidateFile reports the exact message for each client-side rule", () => {
    let validate: (file: File) => string | null = () => null;
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ValidateProbe
          onReady={(fn) => {
            validate = fn;
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(validate(makeFile("blank.png", 0, "image/png"))).toBe('"blank.png" is empty');
    expect(validate(makeFile("big.bin", ABSOLUTE_MAX_FILE_SIZE_BYTES + 1))).toBe('"big.bin" is over the 1024 MB limit');
    expect(validate(makeFile("install.BAT", 10))).toBe('"install.BAT" is not an allowed file type');
    expect(validate(makeFile("スクリーンショット.png", 1024, "image/png"))).toBeNull();
  });

  // BUG: components/uploads/upload-queue.tsx:149-160 — retry() re-queues any
  // item with status "error" without re-running validateFile(). Reproduce:
  // choose a 0-byte or .EXE file (the queue shows the validation alert and makes
  // no request), then click Retry — startUpload is called with the invalid file,
  // bypassing the empty/oversized/blocked-extension pre-flight check.
  it("does not upload a file that failed client-side validation when Retry is clicked", () => {
    renderQueue();
    const blocked = makeFile("malware.EXE", 512, "application/octet-stream");
    chooseFiles(blocked);
    expect(startUpload).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("not an allowed file type");

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: en.common.retry }));
    expect(startUpload).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("not an allowed file type");
  });
});
