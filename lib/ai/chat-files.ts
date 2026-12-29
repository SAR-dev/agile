import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { aiChatFiles as F, aiChatMessages as M } from "@/db/schema/ai-chat";
import { sanitizeName } from "@/lib/attachments/filename";
import { assertQuotaFits } from "@/lib/attachments/shared";
import { scanStream, virusScanEffective, virusScanTarget } from "@/lib/attachments/virus-scan";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { deleteObject, fetchObject, fetchObjectStream, headObject, presignGet, presignPut, putObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import {
  CHAT_FILE_PROBLEM_KEYS,
  CHAT_FILE_TEXT_CAP,
  CHAT_IMAGE_MIME_TYPES,
  type ChatFileView,
  type ChatUploads,
  chatFileKind,
  chatFileProblem,
  chatFileType,
  chatKindAllowed,
  MAX_CHAT_FILE_BYTES,
  MAX_FILES_PER_CHAT,
  MAX_FILES_PER_QUESTION,
  MAX_IMAGES_PER_REQUEST,
  MAX_PDF_PAGES,
} from "./chat-file-limits";
import { assertEnabled, assertMayUse, type ChatScope, inProject } from "./chat-history";
import { prepareChatImage } from "./chat-image";
import { extractPdfText, type PdfProblem } from "./chat-pdf";
import { type AiSettingsView, getSettings } from "./settings-service";

const UPLOAD_TTL = 600;
const HOUR_MS = 3_600_000;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function ownedBy({ ctx, workspaceId, projectId }: ChatScope) {
  return and(eq(F.userId, ctx.userId), eq(F.workspaceId, workspaceId), inProject(F.projectId, projectId));
}

const view = (row: { id: string; filename: string; sizeBytes: number }): ChatFileView => ({
  id: row.id,
  name: row.filename,
  sizeBytes: row.sizeBytes,
});

const PDF_PROBLEM_KEYS = {
  encrypted: "pdfEncrypted",
  pages: "pdfPages",
  scanned: "pdfScanned",
  timeout: "pdfTimeout",
  unreadable: "pdfUnreadable",
} as const satisfies Record<PdfProblem, string>;

type Rejection =
  | (typeof CHAT_FILE_PROBLEM_KEYS)[keyof typeof CHAT_FILE_PROBLEM_KEYS]
  | (typeof PDF_PROBLEM_KEYS)[PdfProblem]
  | "fileNotText"
  | "fileNotImage"
  | "fileMissing"
  | "fileLimit";

function rejected(key: Rejection) {
  return new ValidationError({ key: `ai.${key}`, values: { count: key === "pdfPages" ? MAX_PDF_PAGES : MAX_FILES_PER_CHAT } });
}

export function uploadsOf(settings: Pick<AiSettingsView, "allowPdfUploads" | "supportsImages">): ChatUploads {
  return { pdf: settings.allowPdfUploads, images: settings.supportsImages };
}

async function findOwn(scope: ChatScope, fileId: string) {
  const [row] = await db
    .select()
    .from(F)
    .where(and(eq(F.id, fileId), ownedBy(scope)))
    .limit(1);
  if (!row) throw new NotFoundError("File not found");
  return row;
}

async function discard(row: { id: string; storageKey: string }): Promise<void> {
  await deleteObject(row.storageKey);
  await db.delete(F).where(eq(F.id, row.id));
}

export async function requestChatFile(scope: ChatScope, input: { filename: string; sizeBytes: number }) {
  const uploads = uploadsOf(await assertEnabled(scope));
  const problem = chatFileProblem(input.filename, input.sizeBytes, uploads);
  if (problem) throw rejected(CHAT_FILE_PROBLEM_KEYS[problem]);
  const mimeType = chatFileType(input.filename) as string;
  const storageKey = `${scope.workspaceId}/ai-chat/${scope.ctx.userId}/${randomUUID()}-${sanitizeName(input.filename)}`;
  const row = await db.transaction(async (tx) => {
    // The same lock attachments take, so the two cannot oversubscribe the quota together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${scope.workspaceId}))`);
    await assertQuotaFits(scope.workspaceId, input.sizeBytes, 0, tx);
    const [inserted] = await tx
      .insert(F)
      .values({
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        userId: scope.ctx.userId,
        filename: input.filename,
        mimeType,
        sizeBytes: input.sizeBytes,
        storageKey,
        createdAt: now(),
      })
      .returning({ id: F.id });
    return inserted;
  });
  if (!row) throw new ValidationError("Upload could not be started");
  const uploadUrl = await presignPut(storageKey, mimeType, input.sizeBytes, UPLOAD_TTL);
  return { fileId: row.id, uploadUrl, contentType: mimeType };
}

/** The text of the upload, or null when the bytes are not UTF-8 text. */
function decodeText(bytes: Buffer): string | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // PostgreSQL cannot store NUL, and it marks a binary file.
    return text.includes("\u0000") ? null : text;
  } catch {
    return null;
  }
}

/** The text to keep from an upload, or why the bytes cannot be used. */
async function readText(bytes: Buffer, kind: "text" | "pdf"): Promise<{ text: string } | { rejection: Rejection }> {
  const sniffed = await fileTypeFromBuffer(bytes);
  if (kind === "pdf") {
    if (sniffed?.mime !== "application/pdf") return { rejection: "pdfUnreadable" };
    const result = await extractPdfText(bytes);
    return result.ok ? { text: result.text } : { rejection: PDF_PROBLEM_KEYS[result.problem] };
  }
  // XML is the one signature `file-type` reports for ordinary text.
  const text = sniffed && sniffed.mime !== "application/xml" ? null : decodeText(bytes);
  if (text === null) return { rejection: "fileNotText" };
  return text.trim() ? { text } : { rejection: "fileEmpty" };
}

/**
 * Stores the re-encoded image under a new key. The browser still holds an upload URL for the old one,
 * so only a key it never saw is sure to keep the checked bytes.
 */
async function storeImage(row: typeof F.$inferSelect, bytes: Buffer): Promise<ChatFileView> {
  const image = await prepareChatImage(bytes);
  if (!image) {
    await discard(row);
    throw rejected("fileNotImage");
  }
  const storageKey = `${row.storageKey.slice(0, row.storageKey.lastIndexOf("/"))}/${randomUUID()}-${sanitizeName(row.filename)}`;
  await putObject(storageKey, image.bytes, image.mimeType);
  const updated = await db
    .update(F)
    .set({ ready: true, storageKey, mimeType: image.mimeType, sizeBytes: image.bytes.length })
    .where(and(eq(F.id, row.id), eq(F.ready, false)))
    .returning({ id: F.id });
  // Lost to another confirm of the same file: its copy is the one on the row.
  await deleteObject(updated.length > 0 ? row.storageKey : storageKey);
  return view({ ...row, sizeBytes: image.bytes.length });
}

/** Checks the stored bytes, then keeps their text or a cleaned image. A file that fails is removed. */
export async function confirmChatFile(scope: ChatScope, fileId: string): Promise<ChatFileView> {
  const uploads = uploadsOf(await assertEnabled(scope));
  const row = await findOwn(scope, fileId);
  if (row.ready) return view(row);
  const kind = chatFileKind(row.mimeType);
  if (!chatKindAllowed(kind, uploads)) {
    await discard(row);
    throw rejected(kind === "pdf" ? "pdfOff" : "imagesOff");
  }
  const head = await headObject(row.storageKey);
  if (!head) throw rejected("fileMissing");
  if (head.contentLength > MAX_CHAT_FILE_BYTES[kind]) {
    await discard(row);
    throw rejected("fileSize");
  }

  const scan = await virusScanEffective();
  if (scan.active) {
    const result = await scanStream(await fetchObjectStream(row.storageKey), { ...virusScanTarget(), timeoutMs: scan.timeoutMs });
    if (result.status === "infected") {
      await discard(row);
      throw new ValidationError({ key: "virusDetected", values: { name: result.detection } });
    }
    if (result.status === "error") {
      logger.warn({ fileId, error: result.message, failClosed: scan.failClosed }, "virus scan failed");
      if (scan.failClosed) {
        await discard(row);
        throw new ValidationError({ key: "virusScanUnavailable" });
      }
    }
  }

  const bytes = await fetchObject(row.storageKey);
  if (kind === "image") return storeImage(row, bytes);
  const read = await readText(bytes, kind);
  if ("rejection" in read) {
    await discard(row);
    throw rejected(read.rejection);
  }
  await db.update(F).set({ ready: true, sizeBytes: bytes.length, extractedText: read.text }).where(eq(F.id, row.id));
  return view({ ...row, sizeBytes: bytes.length });
}

/** Only a file that was never sent. A sent one stays with its question. */
export async function removeChatFile(scope: ChatScope, fileId: string): Promise<void> {
  assertMayUse(scope);
  const row = await findOwn(scope, fileId);
  if (row.messageId) throw rejected("fileMissing");
  await discard(row);
}

/** Puts uploaded files on a new question. Runs inside the transaction that saves it. */
export async function attachFiles(
  tx: Transaction,
  scope: ChatScope,
  chatId: string,
  messageId: string,
  fileIds: readonly string[],
  uploads: ChatUploads,
): Promise<void> {
  const ids = [...new Set(fileIds)];
  if (ids.length === 0) return;
  if (ids.length > MAX_FILES_PER_QUESTION) throw rejected("fileLimit");
  const [existing] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(F)
    .innerJoin(M, eq(M.id, F.messageId))
    .where(eq(M.chatId, chatId));
  if ((existing?.total ?? 0) + ids.length > MAX_FILES_PER_CHAT) throw rejected("fileLimit");
  const attached = await tx
    .update(F)
    .set({ messageId })
    .where(and(inArray(F.id, ids), ownedBy(scope), eq(F.ready, true), isNull(F.messageId)))
    .returning({ mimeType: F.mimeType });
  if (attached.length !== ids.length) throw rejected("fileMissing");
  const refused = attached.map((file) => chatFileKind(file.mimeType)).find((kind) => !chatKindAllowed(kind, uploads));
  if (refused) throw rejected(refused === "pdf" ? "pdfOff" : "imagesOff");
}

/** Files by message id, for showing a saved chat. The caller must have checked that the messages are theirs. */
export async function filesByMessage(messageIds: readonly string[]): Promise<Map<string, ChatFileView[]>> {
  const found = new Map<string, ChatFileView[]>();
  if (messageIds.length === 0) return found;
  const rows = await db
    .select({ id: F.id, filename: F.filename, sizeBytes: F.sizeBytes, messageId: F.messageId })
    .from(F)
    .where(inArray(F.messageId, [...messageIds]))
    .orderBy(F.createdAt, F.id);
  for (const row of rows) {
    if (!row.messageId) continue;
    found.set(row.messageId, [...(found.get(row.messageId) ?? []), view(row)]);
  }
  return found;
}

/** `files` newest first, so a follow-up question drops the oldest text when the cap is reached. */
export function formatChatFiles(files: readonly { name: string; text: string }[], cap = CHAT_FILE_TEXT_CAP) {
  const shortened: string[] = [];
  const blocks: string[] = [];
  let left = cap;
  files.forEach(({ name, text }, index) => {
    // An even share of what is left, so one long file cannot crowd out the others.
    const share = Math.floor(left / (files.length - index));
    const body =
      text.length > share
        ? Array.from(text.slice(0, share))
            .join("")
            .replace(/[\uD800-\uDBFF]$/, "")
        : text;
    if (body.length < text.length) shortened.push(name);
    left -= body.length;
    blocks.push(`Uploaded file "${name.replace(/["\r\n]+/g, " ")}":\n${body}`);
  });
  return { block: blocks.join("\n\n"), shortened };
}

/** The text of the files on these questions (oldest first), ready for the model. */
export async function loadFileContext(workspaceId: string, messageIds: readonly string[]) {
  if (messageIds.length === 0) return { block: "", shortened: [] as string[] };
  const rows = await db
    .select({ name: F.filename, text: F.extractedText, mimeType: F.mimeType, messageId: F.messageId })
    .from(F)
    // Images have no text; `loadChatImages` sends them.
    .where(and(inArray(F.messageId, [...messageIds]), isNotNull(F.extractedText)))
    .orderBy(F.createdAt, F.id);
  // Turning a type off also stops sending what was uploaded before.
  const uploads = uploadsOf(await getSettings(workspaceId));
  const allowed = rows.filter((row) => chatKindAllowed(chatFileKind(row.mimeType), uploads));
  const newestFirst = [...messageIds].reverse().flatMap((id) => allowed.filter((row) => row.messageId === id));
  return formatChatFiles(newestFirst.map((row) => ({ name: row.name, text: row.text ?? "" })));
}

export type ChatImage = { name: string; mediaType: string; data: Uint8Array };

/**
 * The newest images on these questions (oldest first), as one list per question. Empty when the
 * workspace does not send images. The bytes go to the model, never a storage URL.
 */
export async function loadChatImages(workspaceId: string, messageIds: readonly string[]): Promise<ChatImage[][]> {
  const found: ChatImage[][] = messageIds.map(() => []);
  if (messageIds.length === 0 || !(await getSettings(workspaceId)).supportsImages) return found;
  const rows = await db
    .select({ name: F.filename, mimeType: F.mimeType, storageKey: F.storageKey, messageId: F.messageId })
    .from(F)
    .where(and(inArray(F.messageId, [...messageIds]), inArray(F.mimeType, [...CHAT_IMAGE_MIME_TYPES]), eq(F.ready, true)))
    .orderBy(F.createdAt, F.id);
  const newest = messageIds.flatMap((id) => rows.filter((row) => row.messageId === id)).slice(-MAX_IMAGES_PER_REQUEST);
  for (const row of newest) {
    const data = await fetchObject(row.storageKey);
    found[messageIds.indexOf(row.messageId as string)]?.push({ name: row.name, mediaType: row.mimeType, data });
  }
  return found;
}

/** A forced download for the person who uploaded the file. The caller checks project access through `scope`. */
export async function chatFileDownloadUrl(scope: ChatScope, fileId: string): Promise<string> {
  assertMayUse(scope);
  const row = await findOwn(scope, fileId);
  if (!row.ready) throw new NotFoundError("File not found");
  return presignGet(row.storageKey, { filename: row.filename, inline: false, expiresInSeconds: 300 });
}

/**
 * Removes files no question holds: never sent, or left behind by a deleted chat or question. A day's
 * grace keeps a file that is still waiting in the composer. Unfinished uploads go after an hour.
 */
export async function sweepChatFiles(
  at: Date = now(),
  removeObject: (key: string) => Promise<void> = deleteObject,
  cap = 500,
): Promise<{ chatFiles: number }> {
  const stale = await db
    .select({ id: F.id, storageKey: F.storageKey })
    .from(F)
    .where(
      and(
        isNull(F.messageId),
        or(
          lt(F.createdAt, new Date(at.getTime() - 24 * HOUR_MS)),
          and(eq(F.ready, false), lt(F.createdAt, new Date(at.getTime() - HOUR_MS))),
        ),
      ),
    )
    .limit(cap);
  let removed = 0;
  for (const row of stale) {
    try {
      await removeObject(row.storageKey);
      await db.delete(F).where(eq(F.id, row.id));
      removed += 1;
    } catch (error) {
      logger.warn({ err: error, fileId: row.id }, "chat file cleanup failed for one row");
    }
  }
  logger.info({ removed }, "chat files cleaned");
  return { chatFiles: removed };
}
