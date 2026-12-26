"use client";

import { type DragEvent, useEffect, useRef, useState } from "react";
import { useUploadQueue } from "@/components/uploads/upload-queue";
import type { UploadParent } from "@/lib/attachments/upload-client";
import { namedCopy, screenshotFileName } from "@/lib/attachments/upload-client";
import { isEditorTarget } from "@/lib/client/is-typing-target";
import { useTicketRefresh } from "./ticket-refresh";

/**
 * The ticket's attachment uploads plus the page-level drop target and paste
 * capture. Drops and pastes inside the description editor (or any field)
 * belong to that control, not to this target.
 */
export function useTicketFileDrop(ticketId: string) {
  return useFileDrop({ ticketId });
}

/** The same target for any upload parent; `enabled: false` leaves drops and pastes alone. */
export function useFileDrop(parent: UploadParent, enabled = true) {
  const refresh = useTicketRefresh();
  const uploads = useUploadQueue(parent);
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;

  // A finished upload means the stored list is stale; refresh once per new file.
  const uploadedCount = uploads.done.length;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (uploadedCount > 0) refreshRef.current();
  }, [uploadedCount]);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const [dropActive, setDropActive] = useState(false);
  const dropDepth = useRef(0);

  const onDrop = (event: React.DragEvent) => {
    dropDepth.current = 0;
    setDropActive(false); // always clear the overlay
    if (event.defaultPrevented) return; // a child (the attachment box) already took the files
    const files = event.dataTransfer?.files;
    if (!enabled || !files?.length || isEditorTarget(event.target)) return;
    event.preventDefault();
    uploadsRef.current.add(files);
  };

  // A screenshot pasted anywhere on the ticket lands in the attachments, named.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (!enabledRef.current || isEditorTarget(event.target)) return;
      const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (images.length === 0) return;
      event.preventDefault();
      uploadsRef.current.add(images.map((file, index) => namedCopy(file, screenshotFileName(new Date(Date.now() + index)))));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const onDragEnter = (event: DragEvent) => {
    if (!enabled || !event.dataTransfer?.types.includes("Files") || isEditorTarget(event.target)) return;
    event.preventDefault();
    dropDepth.current += 1;
    setDropActive(true);
  };

  const onDragOver = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  };

  const onDragLeave = () => {
    dropDepth.current = Math.max(0, dropDepth.current - 1);
    if (dropDepth.current === 0) setDropActive(false);
  };

  return { uploads, dropActive, onDragEnter, onDragOver, onDragLeave, onDrop };
}
