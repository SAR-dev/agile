"use client";

import { Monitor, Square } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

// Vidstack touches `window` while its module evaluates, so it must stay out of SSR.
const VideoBlock = dynamic(() => import("@/components/tickets/video-block").then((module) => module.VideoBlock), { ssr: false });

/** Desktop browsers only: getDisplayMedia is missing on mobile and older browsers. */
export function screenRecordingSupported(): boolean {
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getDisplayMedia) &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function pickRecordingType(): string {
  for (const type of ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Combines the captured screen with the optional microphone. System audio and
 * the microphone are mixed through an AudioContext, since MediaRecorder records
 * only one audio track per stream reliably.
 */
function buildRecordingStream(display: MediaStream, mic: MediaStream | null): { stream: MediaStream; close: () => void } {
  const videoTracks = display.getVideoTracks();
  const displayAudio = display.getAudioTracks();
  if (!mic && displayAudio.length === 0) return { stream: new MediaStream(videoTracks), close: () => undefined };
  if (!mic || displayAudio.length === 0) {
    const audio = mic ? mic.getAudioTracks() : displayAudio;
    return { stream: new MediaStream([...videoTracks, ...audio]), close: () => undefined };
  }
  const context = new AudioContext();
  const destination = context.createMediaStreamDestination();
  context.createMediaStreamSource(new MediaStream(displayAudio)).connect(destination);
  context.createMediaStreamSource(new MediaStream(mic.getAudioTracks())).connect(destination);
  return {
    stream: new MediaStream([...videoTracks, ...destination.stream.getAudioTracks()]),
    close: () => void context.close(),
  };
}

/** Shown in place of the record button where screen capture is unavailable. */
export function ScreenRecordingUnsupported() {
  const t = useTranslations("editor");
  return <p className="text-sm text-muted-foreground">{t("screenRecordUnsupported")}</p>;
}

/**
 * Records a tab, window or the whole screen (the browser's own picker decides),
 * with an optional microphone. When the recording stops, a preview opens with
 * Attach and Discard; nothing is uploaded until the user attaches it. Renders
 * nothing where screen capture is unavailable.
 */
export function ScreenRecordButton({ onAttach, failedMessage }: { onAttach: (file: File) => void; failedMessage: string }) {
  const t = useTranslations("editor");
  const [supported, setSupported] = React.useState(false);
  const [recording, setRecording] = React.useState(false);
  const [withMic, setWithMic] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const [preview, setPreview] = React.useState<File | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamsRef = React.useRef<MediaStream[]>([]);
  const closeMixRef = React.useRef<(() => void) | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setSupported(screenRecordingSupported());
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamsRef.current.forEach((stream) => {
        for (const track of stream.getTracks()) track.stop();
      });
      closeMixRef.current?.();
    };
  }, []);

  const releaseStreams = React.useCallback(() => {
    for (const stream of streamsRef.current) {
      for (const track of stream.getTracks()) track.stop();
    }
    streamsRef.current = [];
    closeMixRef.current?.();
    closeMixRef.current = null;
  }, []);

  const stop = React.useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state !== "inactive") recorderRef.current?.stop();
    setRecording(false);
  }, []);

  const start = async () => {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      streamsRef.current = [display];
      const mic = withMic ? await navigator.mediaDevices.getUserMedia({ audio: true }) : null;
      if (mic) streamsRef.current.push(mic);
      const mixed = buildRecordingStream(display, mic);
      closeMixRef.current = mixed.close;

      const type = pickRecordingType();
      const recorder = new MediaRecorder(mixed.stream, type ? { mimeType: type } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const recordedType = recorder.mimeType.split(";")[0] || "video/webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        releaseStreams();
        if (blob.size > 0) {
          const extension = recordedType.includes("mp4") ? "mp4" : "webm";
          setPreview(new File([blob], `screen-recording-${Date.now()}.${extension}`, { type: recordedType }));
        }
      };
      // Ending the share from the browser's own bar stops the recording too.
      display.getVideoTracks()[0]?.addEventListener("ended", stop);
      recorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    } catch (error) {
      releaseStreams();
      const denied = error instanceof Error && error.name === "NotAllowedError";
      if (!denied) toast.error(failedMessage);
    }
  };

  if (!supported) return null;
  return (
    <>
      {recording ? (
        <Button type="button" size="sm" variant="destructive" className="h-7 gap-1.5" aria-label={t("stopScreenRecording")} onClick={stop}>
          <Square className="size-3.5" aria-hidden="true" />
          <span className="tabular-nums">{formatElapsed(seconds)}</span>
        </Button>
      ) : (
        <span className="inline-flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5"
            aria-label={t("recordScreen")}
            onClick={() => void start()}
          >
            <Monitor className="size-4" aria-hidden="true" />
          </Button>
          <Label className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
            <Switch checked={withMic} onCheckedChange={setWithMic} aria-label={t("screenRecordMic")} />
            {t("screenRecordMic")}
          </Label>
        </span>
      )}
      <ScreenRecordPreview
        file={preview}
        onAttach={(file) => {
          setPreview(null);
          onAttach(file);
        }}
        onDiscard={() => setPreview(null)}
      />
    </>
  );
}

/** Preview of a finished recording with Attach and Discard. Nothing is uploaded before Attach. */
function ScreenRecordPreview({ file, onAttach, onDiscard }: { file: File | null; onAttach: (file: File) => void; onDiscard: () => void }) {
  const t = useTranslations("editor");
  const url = React.useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  React.useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  if (!file || !url) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onDiscard()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("screenPreviewTitle")}</DialogTitle>
          <DialogDescription>{t("screenPreviewDescription")}</DialogDescription>
        </DialogHeader>
        <VideoBlock src={url} downloadUrl={url} mimeType={file.type} />
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onDiscard}>
            {t("screenDiscard")}
          </Button>
          <Button type="button" onClick={() => onAttach(file)}>
            {t("screenAttach")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
