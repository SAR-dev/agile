"use client";

import { type Editor, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from "@tiptap/react";
import { Music } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { AudioRecordButton } from "@/components/issues/audio-recorder";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl, forceDownloadUrl } from "@/lib/attachments/urls";
import { type AudioAttrs, AudioNodeBase } from "./audio-node-base";
import { ToolButton } from "./tool-button";

// @vidstack/react reads window.requestAnimationFrame while evaluating; the block only
// renders inside the browser-created editor, so keep it out of the server bundle.
const AudioBlock = dynamic(() => import("@/components/issues/audio-block").then((mod) => mod.AudioBlock), { ssr: false });

export type { AudioAttrs };

// Vidstack touches `window` while its module evaluates, which throws during SSR of the
// editor route (the "1 Issue" dev badge); the player only ever renders in the browser.
const AudioBlock = dynamic(() => import("@/components/issues/audio-block").then((module) => module.AudioBlock), { ssr: false });

/** Any `audio/*` file is taken: formats the browser cannot play still upload and fall back to a download link. */
export function isAudioFile(file: File): boolean {
  return file.type.startsWith("audio/");
}

/** Inserts an audio block for an already uploaded attachment at the cursor. */
export function insertAudioBlock(editor: Editor, attachmentId: string): void {
  editor.chain().focus().insertContent({ type: "audio", attrs: { attachmentId } }).run();
}

/**
 * Uploads each file through the surface's upload callback and inserts an audio
 * block for it. A null result means the surface keeps the file as a plain
 * attachment (a new issue that does not exist yet), so nothing is inserted.
 */
export async function uploadAndInsertAudio(
  editor: Editor,
  files: File[],
  upload: (file: File) => Promise<string | null>,
  failureMessage: string,
): Promise<void> {
  for (const file of files) {
    try {
      const attachmentId = attachmentIdFromDownloadUrl(await upload(file));
      if (attachmentId) insertAudioBlock(editor, attachmentId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : failureMessage);
    }
  }
}

/** Opens the system file picker for audio and inserts what was chosen (used by `/` and the insert menus). */
export function pickAndInsertAudio(editor: Editor, upload: (file: File) => Promise<string | null>, failureMessage: string): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "audio/*";
  input.multiple = true;
  input.onchange = () => {
    const files = Array.from(input.files ?? []);
    if (files.length > 0) void uploadAndInsertAudio(editor, files, upload, failureMessage);
  };
  input.click();
}

/** Toolbar buttons: upload an audio file, or record one from the microphone. */
export function AudioInsertButton({ editor, upload }: { editor: Editor; upload: (file: File) => Promise<string | null> }) {
  const te = useTranslations("editor");
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <ToolButton label={te("insertAudio")} onClick={() => inputRef.current?.click()}>
        <Music className="size-4" />
      </ToolButton>
      <AudioRecordButton
        failedMessage={te("audioUploadFailed")}
        onRecorded={(file) => void uploadAndInsertAudio(editor, [file], upload, te("audioUploadFailed"))}
      />
      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        multiple
        className="sr-only"
        aria-label={te("insertAudio")}
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) void uploadAndInsertAudio(editor, files, upload, te("audioUploadFailed"));
        }}
      />
    </>
  );
}

function AudioView({ editor, node, deleteNode, selected }: NodeViewProps) {
  const attrs = node.attrs as AudioAttrs;
  const attachmentId = typeof attrs.attachmentId === "string" ? attrs.attachmentId : "";
  const editable = useEditorState({ editor, selector: ({ editor: current }) => current.isEditable });
  if (!attachmentId) return null;
  const src = attachmentDownloadUrl(attachmentId);
  return (
    <NodeViewWrapper data-audio-node className="my-2">
      <AudioBlock
        src={src}
        downloadUrl={forceDownloadUrl(src)}
        onRemove={editable ? () => deleteNode() : undefined}
        className={selected ? "ring-2 ring-primary" : undefined}
      />
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const AudioNode = AudioNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AudioView);
  },
});
