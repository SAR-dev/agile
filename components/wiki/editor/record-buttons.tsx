"use client";

import type { Editor } from "@tiptap/react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { AudioRecordButton } from "@/components/tickets/audio-recorder";
import { uploadAndInsertAudio } from "./audio-node";
import { uploadAndInsertVideos } from "./video-node";

const ScreenRecordButton = dynamic(() => import("@/components/tickets/screen-recorder").then((mod) => mod.ScreenRecordButton), {
  ssr: false,
});

/**
 * Screen and voice recording. These stay mounted above the editor rather than in
 * a floating menu: a menu closes as the caret moves, which would drop the recording.
 */
export function RecordButtons({ editor, upload }: { editor: Editor; upload: (file: File) => Promise<string | null> }) {
  const te = useTranslations("editor");
  return (
    <>
      <ScreenRecordButton
        failedMessage={te("videoUploadFailed")}
        onAttach={(file) => void uploadAndInsertVideos(editor, [file], upload, te("videoUploadFailed"))}
      />
      <AudioRecordButton
        failedMessage={te("audioUploadFailed")}
        onRecorded={(file) => void uploadAndInsertAudio(editor, [file], upload, te("audioUploadFailed"))}
      />
    </>
  );
}
