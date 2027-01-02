import { z } from "zod";

const fields = {
  name: z.string().trim().min(1).max(80),
  capacity: z.number().int().min(1).max(10_000).nullable(),
  note: z.string().trim().max(200).nullable(),
};

export const createPlaceSchema = z.object({ workspaceId: z.uuid(), ...fields });
export const updatePlaceSchema = createPlaceSchema.extend({ placeId: z.uuid() });
export const setPlaceArchivedSchema = z.object({ workspaceId: z.uuid(), placeId: z.uuid(), archived: z.boolean() });

export type CreatePlaceInput = z.infer<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.infer<typeof updatePlaceSchema>;
export type SetPlaceArchivedInput = z.infer<typeof setPlaceArchivedSchema>;
