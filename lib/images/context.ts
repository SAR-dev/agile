import { z } from "zod";

/**
 * Upload contexts, each with its own image processing policy. Kept in a
 * dependency-free module so client code (upload queue, schemas) can refer
 * to contexts without importing the server-side policy/DB layer.
 */
export const UPLOAD_CONTEXTS = ["issue", "comment", "wiki", "project_icon"] as const;
export type UploadContext = (typeof UPLOAD_CONTEXTS)[number];
export const uploadContextSchema = z.enum(UPLOAD_CONTEXTS);

export function isUploadContext(value: string | null | undefined): value is UploadContext {
  return value !== null && value !== undefined && (UPLOAD_CONTEXTS as readonly string[]).includes(value);
}
