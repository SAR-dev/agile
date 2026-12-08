import { z } from "zod";

/** Input schema for the command palette search. Lives outside `app/actions` because a
 * `"use server"` module may only export async functions — exporting this object from one
 * breaks every action on a workspace page with a 500. */
export const paletteSearchSchema = z.object({
  ws: z.string().min(1).max(64),
  q: z.string().max(200).default(""),
});
