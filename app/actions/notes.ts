"use server";

import { z } from "zod";
import { createNoteSchema, deleteNoteSchema, listNotesSchema, reorderNoteSchema, updateNoteSchema } from "@/lib/notes/schemas";
import { createNote, deleteNote, getNote, listNotes, reorderNote, updateNote } from "@/lib/notes/service";
import { defineAction, signedInOnly } from "./_define";

const readNoteSchema = z.object({ noteId: z.uuid() });

/** Notes are private per user and outside workspaces; the service scopes every query to `ctx.userId`. */
export const listNotesAction = defineAction({
  name: "notes.list",
  schema: listNotesSchema,
  authorize: signedInOnly,
  run: (ctx, data) => listNotes(ctx, data),
});

export const getNoteAction = defineAction({
  name: "notes.get",
  schema: readNoteSchema,
  authorize: signedInOnly,
  run: (ctx, data) => getNote(ctx, data.noteId),
});

export const createNoteAction = defineAction({
  name: "notes.create",
  schema: createNoteSchema,
  authorize: signedInOnly,
  run: (ctx, data) => createNote(ctx, data),
});

export const updateNoteAction = defineAction({
  name: "notes.update",
  schema: updateNoteSchema,
  authorize: signedInOnly,
  run: (ctx, data) => updateNote(ctx, data),
});

export const reorderNoteAction = defineAction({
  name: "notes.reorder",
  schema: reorderNoteSchema,
  authorize: signedInOnly,
  run: (ctx, data) => reorderNote(ctx, data),
});

export const deleteNoteAction = defineAction({
  name: "notes.delete",
  schema: deleteNoteSchema,
  authorize: signedInOnly,
  run: async (ctx, data) => {
    await deleteNote(ctx, data.noteId);
    return { ok: true };
  },
});
