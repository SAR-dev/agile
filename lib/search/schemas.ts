import { z } from "zod";

/** Input schema for the command palette search. Lives outside `app/actions` because a
 * `"use server"` module may only export async functions — exporting this object from one
 * breaks every action on a workspace page with a 500. */
export const paletteSearchSchema = z.object({
  ws: z.string().min(1).max(64),
  q: z.string().max(200).default(""),
});

/** Search-page load-more (A2b): same filters as the page, plus sort + cursor. */
export const searchPageSchema = z.object({
  ws: z.string().min(1).max(64),
  q: z.string().max(200).default(""),
  filters: z
    .object({
      project: z.string().max(64).optional(),
      space: z.string().max(64).optional(),
      type: z.string().max(64).optional(),
      status: z.string().max(64).optional(),
      assignee: z.string().max(64).optional(),
    })
    .default({}),
  sort: z.enum(["relevance", "updated", "created", "due", "priority"]).optional(),
  cursor: z.string().max(2000).nullable().optional(),
});
