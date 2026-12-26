"use client";

import { Mic, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Preferred container for what MediaRecorder produces: WebM/Opus in Chromium and Firefox, MP4 in Safari. */
function pickRecordingType(): string {
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function extensionFor(type: string): string {
  if (type.includes("mp4")) return "m4a";
  if (type.includes("ogg")) return "ogg";
  return "webm";
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Toggle button that records from the microphone: first press starts, second
 * press stops and hands the recording to `onRecorded` as a File. Renders nothing
 * where MediaRecorder or getUserMedia is missing (older mobile browsers, insecure origins).
 */
export function AudioRecordButton({ onRecorded, failedMessage }: { onRecorded: (file: File) => void; failedMessage: string }) {
  const t = useTranslations("editor");
  const [supported, setSupported] = React.useState(false);
  const [recording, setRecording] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<number | null>(null);
  const onRecordedRef = React.useRef(onRecorded);
  onRecordedRef.current = onRecorded;

  React.useEffect(() => {
    setSupported(typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia));
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
    };
  }, []);

  const stop = React.useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.stop();
    setRecording(false);
  }, []);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const type = pickRecordingType();
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const recordedType = recorder.mimeType.split(";")[0] || type || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        if (blob.size > 0)
          onRecordedRef.current(new File([blob], `recording-${Date.now()}.${extensionFor(recordedType)}`, { type: recordedType }));
      };
      recorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    } catch (error) {
      toast.error(error instanceof Error && error.name === "NotAllowedError" ? t("recordAudioDenied") : failedMessage);
    }
  };

  if (!supported) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant={recording ? "destructive" : "ghost"}
      className="h-7 gap-1.5"
      aria-label={recording ? t("stopRecordingAudio") : t("recordAudio")}
      onClick={() => (recording ? stop() : void start())}
    >
      {recording ? (
        <>
          <Square className="size-3.5" aria-hidden="true" />
          <span className="tabular-nums">{formatElapsed(seconds)}</span>
        </>
      ) : (
        <Mic className="size-4" aria-hidden="true" />
      )}
    </Button>
  );
}
