import { z } from "zod";

/** The document's structure is validated by the service (`checkContentJson`). */
const bodyJson = z.record(z.string(), z.unknown());

export const listNotesSchema = z.object({ cursor: z.string().max(200).optional(), query: z.string().max(100).optional() });
export const createNoteSchema = z.object({ title: z.string().max(120), bodyJson });
export const updateNoteSchema = z.object({
  noteId: z.uuid(),
  title: z.string().max(120),
  bodyJson,
  expectedUpdatedAt: z.string().optional(),
});
export const reorderNoteSchema = z.object({
  noteId: z.uuid(),
  beforeId: z.uuid().nullable(),
  afterId: z.uuid().nullable(),
});
export const deleteNoteSchema = z.object({ noteId: z.uuid() });
