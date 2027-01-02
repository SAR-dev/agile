"use server";

import { assertCan } from "@/lib/permissions/can";
import { createPlaceSchema, setPlaceArchivedSchema, updatePlaceSchema } from "@/lib/places/schemas";
import { createPlace, setPlaceArchived, updatePlace } from "@/lib/places/service";
import { defineAction } from "./_define";
import { refreshWorkspacePages } from "./_result";

export const createPlaceAction = defineAction({
  name: "places.create",
  schema: createPlaceSchema,
  authorize: (ctx, data) => assertCan(ctx, "place:manage", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => {
    const place = await createPlace(ctx, data);
    refreshWorkspacePages();
    return place;
  },
});

export const updatePlaceAction = defineAction({
  name: "places.update",
  schema: updatePlaceSchema,
  authorize: (ctx, data) => assertCan(ctx, "place:manage", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => {
    const place = await updatePlace(ctx, data);
    refreshWorkspacePages();
    return place;
  },
});

export const setPlaceArchivedAction = defineAction({
  name: "places.setArchived",
  schema: setPlaceArchivedSchema,
  authorize: (ctx, data) => assertCan(ctx, "place:manage", { workspaceId: data.workspaceId }),
  workspaceId: (data) => data.workspaceId,
  run: async (ctx, data) => {
    const place = await setPlaceArchived(ctx, data);
    refreshWorkspacePages();
    return place;
  },
});
