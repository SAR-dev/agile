import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { places } from "@/db/schema/places";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { CreatePlaceInput, SetPlaceArchivedInput, UpdatePlaceInput } from "./schemas";
import type { PlaceView } from "./types";

type PlaceRow = typeof places.$inferSelect;

function toView(row: PlaceRow): PlaceView {
  return { id: row.id, name: row.name, capacity: row.capacity, note: row.note, archived: row.archivedAt !== null };
}

/** The workspace's places by name; archived ones only when asked for. Any member may read them. */
export async function listPlaces(ctx: Ctx, workspaceId: string, opts: { includeArchived?: boolean } = {}): Promise<PlaceView[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const rows = await db
    .select()
    .from(places)
    .where(and(eq(places.workspaceId, workspaceId), opts.includeArchived ? undefined : isNull(places.archivedAt)))
    .orderBy(asc(sql`lower(${places.name})`), asc(places.id));
  return rows.map(toView);
}

/** Places by id inside one workspace, for showing next to meetings (archived ones included). */
export async function loadPlaces(workspaceId: string, ids: readonly (string | null)[]): Promise<Map<string, PlaceView>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select()
    .from(places)
    .where(and(eq(places.workspaceId, workspaceId), inArray(places.id, wanted)));
  return new Map(rows.map((row) => [row.id, toView(row)]));
}

function nameTaken(error: unknown): never {
  if (isUniqueViolation(error)) throw new ValidationError({ key: "places.nameTaken" }, { name: "taken" });
  throw error;
}

export async function createPlace(ctx: Ctx, input: CreatePlaceInput): Promise<PlaceView> {
  assertCan(ctx, "place:manage", { workspaceId: input.workspaceId });
  const [row] = await db
    .insert(places)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      capacity: input.capacity,
      note: input.note || null,
      createdBy: ctx.userId,
    })
    .returning()
    .catch(nameTaken);
  if (!row) throw new ValidationError({ key: "places.saveFailed" });
  return toView(row);
}

async function updateRow(workspaceId: string, placeId: string, patch: Partial<PlaceRow>): Promise<PlaceView> {
  const [row] = await db
    .update(places)
    .set(patch)
    .where(and(eq(places.id, placeId), eq(places.workspaceId, workspaceId)))
    .returning()
    .catch(nameTaken);
  if (!row) throw new NotFoundError({ key: "places.notFound" });
  return toView(row);
}

export async function updatePlace(ctx: Ctx, input: UpdatePlaceInput): Promise<PlaceView> {
  assertCan(ctx, "place:manage", { workspaceId: input.workspaceId });
  return updateRow(input.workspaceId, input.placeId, { name: input.name, capacity: input.capacity, note: input.note || null });
}

/** Archive or restore. Existing bookings stay; an archived place takes no new ones. */
export async function setPlaceArchived(ctx: Ctx, input: SetPlaceArchivedInput): Promise<PlaceView> {
  assertCan(ctx, "place:manage", { workspaceId: input.workspaceId });
  return updateRow(input.workspaceId, input.placeId, { archivedAt: input.archived ? now() : null });
}
