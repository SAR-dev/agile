import type { ChatFileView } from "@/lib/ai/chat-file-limits";
import type { ChatReference, ReferenceFile } from "@/lib/ai/reference-types";
import type { ProjectChatMessage } from "./project-chat-provider";

/** `crypto.randomUUID` needs HTTPS; self-hosted installs may be on plain HTTP. */
export function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Chats used to live in the browser. Those copies are removed, never imported. */
export function removeBrowserHistory(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("project-chat:")) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: there is nothing we could have saved either.
  }
}

type SavedMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  finishReason: string | null;
  references?: ChatReference[];
  createdAt?: Date;
  files?: ChatFileView[];
  referenceFiles?: ReferenceFile[];
};

export function toUiMessage({
  id,
  role,
  content,
  finishReason,
  references,
  createdAt,
  files,
  referenceFiles,
}: SavedMessage): ProjectChatMessage {
  const metadata = {
    ...(createdAt ? { createdAt: createdAt.toISOString() } : {}),
    ...(finishReason ? { finishReason } : {}),
    ...(references?.length ? { references } : {}),
    ...(files?.length ? { files } : {}),
    ...(referenceFiles?.length ? { referenceFiles } : {}),
  };
  return { id, role, parts: [{ type: "text", text: content }], ...(Object.keys(metadata).length > 0 ? { metadata } : {}) };
}
