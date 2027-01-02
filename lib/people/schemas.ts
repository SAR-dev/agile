import { z } from "zod";

const scope = z.object({ workspaceId: z.uuid() });
const day = z.iso.date().refine((value) => value >= "2000-01-01" && value <= "2100-12-31", "Date must be a plausible year");

export const addLeaveSchema = scope
  .extend({ startsOn: day, endsOn: day })
  .refine((v) => v.endsOn >= v.startsOn, { message: "The end date is before the start date", path: ["endsOn"] });

export const removeLeaveSchema = scope.extend({ leaveId: z.uuid() });

/** Who of `userIds` is taken at the time a meeting form is showing. */
export const availabilitySchema = scope.extend({
  userIds: z.array(z.uuid()).max(50),
  date: z.iso.date(),
  /** Null = an all-day meeting. */
  startsAt: z.iso.datetime().nullable(),
  durationMinutes: z.number().int().min(5).max(480).nullable(),
  /** The meeting being edited never clashes with itself. */
  excludeMeetingId: z.uuid().optional(),
});

export type AvailabilityQuery = z.infer<typeof availabilitySchema>;
