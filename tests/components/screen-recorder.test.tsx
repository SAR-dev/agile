// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenRecordButton, screenRecordingSupported } from "@/components/tickets/screen-recorder";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));
vi.mock("@/components/tickets/video-block", () => ({
  VideoBlock: ({ src }: { src: string }) => <div data-testid="video-preview" data-src={src} />,
}));

class FakeRecorder {
  static isTypeSupported = vi.fn(() => true);
  static instances: FakeRecorder[] = [];
  mimeType = "video/webm;codecs=vp8,opus";
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: unknown, options?: { mimeType?: string }) {
    if (options?.mimeType) this.mimeType = options.mimeType;
    FakeRecorder.instances.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["video"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const track = { stop: vi.fn(), addEventListener: vi.fn() };
const display = { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [track] };
const mic = { getTracks: () => [track], getVideoTracks: () => [], getAudioTracks: () => [track] };
const getDisplayMedia = vi.fn(async () => display);
const getUserMedia = vi.fn(async () => mic);

beforeEach(() => {
  vi.clearAllMocks();
  FakeRecorder.instances = [];
  FakeRecorder.isTypeSupported.mockReturnValue(true);
  track.stop.mockClear();
  track.addEventListener.mockClear();
  Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: FakeRecorder });
  Object.defineProperty(globalThis, "MediaStream", {
    configurable: true,
    value: class {
      constructor(public tracks: unknown[] = []) {}
      getTracks() {
        return this.tracks;
      }
      getAudioTracks() {
        return [];
      }
    },
  });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia, getUserMedia } });
  Object.defineProperty(globalThis, "AudioContext", {
    configurable: true,
    value: class {
      createMediaStreamDestination = () => ({
        stream: { getAudioTracks: () => [track], getTracks: () => [track] },
      });
      createMediaStreamSource = () => ({ connect: vi.fn() });
      close = vi.fn(async () => undefined);
    },
  });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:video") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});
afterEach(() => cleanup());

const ui = (onAttach = vi.fn()) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor }}>
      <ScreenRecordButton onAttach={onAttach} failedMessage="Screen recording failed" />
    </NextIntlClientProvider>,
  );

describe("ScreenRecordButton", () => {
  it("reports support accurately", () => {
    expect(screenRecordingSupported()).toBe(true);
    Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: undefined });
    expect(screenRecordingSupported()).toBe(false);
  });

  it("renders nothing where screen capture is unsupported", () => {
    Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: undefined });
    ui();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("records a screen without microphone and previews it", async () => {
    const onAttach = vi.fn();
    ui(onAttach);
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordScreen }));
    await waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(track.addEventListener).toHaveBeenCalledWith("ended", expect.any(Function));
    fireEvent.click(screen.getByRole("button", { name: en.editor.stopScreenRecording }));
    expect(await screen.findByText(en.editor.screenPreviewTitle)).toBeTruthy();
    expect(await screen.findByTestId("video-preview")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.editor.screenAttach }));
    expect(onAttach).toHaveBeenCalledTimes(1);
    const file = onAttach.mock.calls[0]?.[0] as File;
    expect(file.name).toMatch(/^screen-recording-\d+\.webm$/);
  });

  it("mixes in the microphone when enabled", async () => {
    ui();
    fireEvent.click(await screen.findByRole("switch", { name: en.editor.screenRecordMic }));
    fireEvent.click(screen.getByRole("button", { name: en.editor.recordScreen }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: true }));
    fireEvent.click(screen.getByRole("button", { name: en.editor.stopScreenRecording }));
    expect(await screen.findByText(en.editor.screenPreviewTitle)).toBeTruthy();
  });

  it("discards the preview without attaching", async () => {
    const onAttach = vi.fn();
    ui(onAttach);
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordScreen }));
    await waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: en.editor.stopScreenRecording }));
    fireEvent.click(await screen.findByRole("button", { name: en.editor.screenDiscard }));
    expect(onAttach).not.toHaveBeenCalled();
  });

  it("reports a non-permission failure", async () => {
    getDisplayMedia.mockRejectedValueOnce(new Error("device"));
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordScreen }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Screen recording failed"));
  });

  it("quietly ignores a permission denial", async () => {
    getDisplayMedia.mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.editor.recordScreen }));
    await act(async () => {});
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
