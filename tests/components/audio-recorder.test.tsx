// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioRecordButton } from "@/components/tickets/audio-recorder";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

class FakeRecorder {
  static isTypeSupported = vi.fn(() => true);
  mimeType = "audio/webm;codecs=opus";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  started = false;
  stopped = false;
  constructor(_stream: unknown, options?: { mimeType?: string }) {
    if (options?.mimeType) this.mimeType = options.mimeType;
    FakeRecorder.instances.push(this);
  }
  static instances: FakeRecorder[] = [];
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] };
const getUserMedia = vi.fn(async () => stream);

beforeEach(() => {
  vi.clearAllMocks();
  FakeRecorder.instances = [];
  FakeRecorder.isTypeSupported.mockReturnValue(true);
  getUserMedia.mockResolvedValue(stream);
  Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: FakeRecorder });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
});
afterEach(() => cleanup());

const ui = (onRecorded = vi.fn()) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor }}>
      <AudioRecordButton onRecorded={onRecorded} failedMessage="Recording failed" />
    </NextIntlClientProvider>,
  );

describe("AudioRecordButton", () => {
  it("renders nothing where recording is unsupported", () => {
    Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: undefined });
    ui();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("records and hands over a file when stopped", async () => {
    const onRecorded = vi.fn();
    ui(onRecorded);
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordAudio }));
    await waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
    expect(FakeRecorder.instances[0]?.started).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: en.editor.stopRecordingAudio }));
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));
    const file = onRecorded.mock.calls[0]?.[0] as File;
    expect(file.name).toMatch(/^recording-\d+\.webm$/);
    expect(file.type).toBe("audio/webm");
    expect(track.stop).toHaveBeenCalled();
  });

  it("uses the m4a extension for an mp4 recording", async () => {
    (FakeRecorder.isTypeSupported as unknown as ReturnType<typeof vi.fn>).mockImplementation((type: string) => type === "audio/mp4");
    const onRecorded = vi.fn();
    ui(onRecorded);
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordAudio }));
    await waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: en.editor.stopRecordingAudio }));
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));
    const file = onRecorded.mock.calls[0]?.[0] as File | undefined;
    expect(file?.name).toMatch(/\.m4a$/);
  });

  it("shows the denied message on NotAllowedError", async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordAudio }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(en.editor.recordAudioDenied));
  });

  it("shows the fallback message on other failures", async () => {
    getUserMedia.mockRejectedValueOnce(new Error("device"));
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordAudio }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Recording failed"));
  });

  it("stops tracks on unmount", async () => {
    const { unmount } = ui();
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordAudio }));
    await waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });
});
