"use client";

import { type Editor, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from "@tiptap/react";
import { Video } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl, forceDownloadUrl } from "@/lib/attachments/urls";
import { ToolButton } from "./tool-button";
import { type VideoAttrs, VideoNodeBase } from "./video-node-base";

// @vidstack/react (inside both) reads window.requestAnimationFrame while evaluating; they
// only render inside the browser-created editor, so keep them out of the server bundle.
const VideoBlock = dynamic(() => import("@/components/issues/video-block").then((mod) => mod.VideoBlock), { ssr: false });
const ScreenRecordButton = dynamic(() => import("@/components/issues/screen-recorder").then((mod) => mod.ScreenRecordButton), {
  ssr: false,
});

export type { VideoAttrs };

// Vidstack touches `window` while its module evaluates, which throws during SSR of the
// editor route (the "1 Issue" dev badge); the player only ever renders in the browser.
const VideoBlock = dynamic(() => import("@/components/issues/video-block").then((module) => module.VideoBlock), { ssr: false });

/** Any `video/*` file is taken: formats the browser cannot play still upload and fall back to a download link. */
export function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/");
}

/** Inserts a video block for an already uploaded attachment at the cursor. */
export function insertVideoBlock(editor: Editor, attachmentId: string): void {
  editor.chain().focus().insertContent({ type: "video", attrs: { attachmentId } }).run();
}

/**
 * Uploads each file through the surface's upload callback (the same one images
 * use, already scoped to the current page or issue) and inserts a video block
 * for it. The callback returns the attachment's download URL; null means the
 * surface keeps the file as a plain attachment instead (a new issue that does
 * not exist yet), so nothing is inserted.
 */
export async function uploadAndInsertVideos(
  editor: Editor,
  files: File[],
  upload: (file: File) => Promise<string | null>,
  failureMessage: string,
): Promise<void> {
  for (const file of files) {
    try {
      const attachmentId = attachmentIdFromDownloadUrl(await upload(file));
      if (attachmentId) insertVideoBlock(editor, attachmentId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : failureMessage);
    }
  }
}

/** Opens the system file picker for videos and inserts what was chosen (used by `/` and the insert menus). */
export function pickAndInsertVideos(editor: Editor, upload: (file: File) => Promise<string | null>, failureMessage: string): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "video/*";
  input.multiple = true;
  input.onchange = () => {
    const files = Array.from(input.files ?? []);
    if (files.length > 0) void uploadAndInsertVideos(editor, files, upload, failureMessage);
  };
  input.click();
}

/** Toolbar button with its hidden file input. */
export function VideoInsertButton({ editor, upload }: { editor: Editor; upload: (file: File) => Promise<string | null> }) {
  const te = useTranslations("editor");
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <ToolButton label={te("insertVideo")} onClick={() => inputRef.current?.click()}>
        <Video className="size-4" />
      </ToolButton>
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        multiple
        className="sr-only"
        aria-label={te("insertVideo")}
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) void uploadAndInsertVideos(editor, files, upload, te("videoUploadFailed"));
        }}
      />
      <ScreenRecordButton
        failedMessage={te("videoUploadFailed")}
        onAttach={(file) => void uploadAndInsertVideos(editor, [file], upload, te("videoUploadFailed"))}
      />
    </>
  );
}

function VideoView({ editor, node, deleteNode, selected }: NodeViewProps) {
  const attrs = node.attrs as VideoAttrs;
  const attachmentId = typeof attrs.attachmentId === "string" ? attrs.attachmentId : "";
  const editable = useEditorState({ editor, selector: ({ editor: current }) => current.isEditable });
  if (!attachmentId) return null;
  const src = attachmentDownloadUrl(attachmentId);
  return (
    <NodeViewWrapper data-video-node className="my-2">
      <VideoBlock
        src={src}
        downloadUrl={forceDownloadUrl(src)}
        onRemove={editable ? () => deleteNode() : undefined}
        className={selected ? "ring-2 ring-primary" : undefined}
      />
    </NodeViewWrapper>
  );
}

/** Editor extension: the server-safe base node plus its React node view. */
export const VideoNode = VideoNodeBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(VideoView);
  },
});
