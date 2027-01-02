import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./identity";
import { places } from "./places";
import { projects } from "./projects";
import { rankText } from "./rank";
import { tickets } from "./tickets";
import { pages } from "./wiki";
import { workspaces } from "./workspaces";

/**
 * The rule of a repeating meeting. Its occurrences are ordinary `meetings` rows, so each keeps its
 * own outcomes, action items and room booking; this row only says how they were generated.
 */
export const meetingRecurrences = pgTable(
  "meeting_recurrences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** daily | weekly | monthly (Zod-validated at the boundary). */
    frequency: text("frequency").notNull(),
    /** Exactly one of the two ends is set. */
    endsOn: date("ends_on"),
    occurrenceCount: integer("occurrence_count"),
    /** The creator's zone: occurrences keep their wall-clock time here across daylight saving changes. */
    timeZone: text("time_zone").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("meeting_recurrences_id_workspace_unique").on(t.id, t.workspaceId),
    check("meeting_recurrences_frequency_check", sql`${t.frequency} in ('daily', 'weekly', 'monthly')`),
    check("meeting_recurrences_end_check", sql`(${t.endsOn} is null) <> (${t.occurrenceCount} is null)`),
  ],
);

/**
 * Lightweight meeting records (roadmap P3): the agenda lives in a real wiki
 * page (`agendaPageId`), outcomes are plain text on the meeting, attendees are
 * workspace members, and action items can be converted into tickets.
 *
 * A meeting belongs to a workspace (`workspaceId`) and may carry an optional
 * project tag (`projectId`). The tag is a filter and the default target for
 * action-item conversion; it is never an access boundary, and deleting the
 * project only clears the tag.
 */
export const meetings = pgTable(
  "meetings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Optional project tag; null = a workspace-level meeting. */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    agendaPageId: uuid("agenda_page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    /** Id of the first meeting of the series; null on a meeting that was not created from another one. */
    seriesId: uuid("series_id"),
    /** The meeting this one was created from ("Create next"); unique, so a meeting has one follow-up at most. */
    previousMeetingId: uuid("previous_meeting_id")
      .unique("meetings_previous_meeting_unique")
      .references((): AnyPgColumn => meetings.id, { onDelete: "set null" }),
    meetingDate: date("meeting_date").notNull(),
    /** The repeating rule this meeting is an occurrence of; null for a single meeting. */
    recurrenceId: uuid("recurrence_id"),
    /** The day the rule gave this occurrence. It stays when the occurrence alone is moved. */
    occurrenceDate: date("occurrence_date"),
    /** Timed start (idea F, option 1); null = all-day meeting on `meetingDate`. */
    startsAt: timestamp("starts_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes"),
    location: text("location"),
    videoUrl: text("video_url"),
    /** Booked place; `location` (free text) is null while this is set. */
    placeId: uuid("place_id"),
    /** The creator's zone: decides which hours an all-day booking covers. */
    timeZone: text("time_zone"),
    /** The booked interval, written only by the `meetings_set_booking` trigger; null = nothing is held. */
    bookedFrom: timestamp("booked_from", { withTimezone: true }),
    bookedTo: timestamp("booked_to", { withTimezone: true }),
    /** Meeting kind: standup | planning | retro | review | other (Zod-validated, no pg enum). */
    kind: text("kind").notNull().default("other"),
    outcomes: text("outcomes"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedBy: uuid("archived_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("meetings_agenda_page_idx").on(t.agendaPageId),
    index("meetings_project_date_idx").on(t.projectId, t.meetingDate),
    index("meetings_workspace_date_idx").on(t.workspaceId, t.meetingDate),
    // No ON DELETE action: places are archived, and a workspace cascade removes both sides together.
    foreignKey({
      name: "meetings_place_workspace_fk",
      columns: [t.placeId, t.workspaceId],
      foreignColumns: [places.id, places.workspaceId],
    }),
    foreignKey({
      name: "meetings_recurrence_workspace_fk",
      columns: [t.recurrenceId, t.workspaceId],
      foreignColumns: [meetingRecurrences.id, meetingRecurrences.workspaceId],
    }),
    unique("meetings_recurrence_occurrence_unique").on(t.recurrenceId, t.occurrenceDate),
    check("meetings_occurrence_check", sql`(${t.recurrenceId} is null) = (${t.occurrenceDate} is null)`),
    check("meetings_kind_check", sql`${t.kind} in ('standup', 'planning', 'retro', 'review', 'other')`),
  ],
);

export const meetingAttendees = pgTable(
  "meeting_attendees",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.userId] }), index("meeting_attendees_user_idx").on(t.userId)],
);

export const meetingActionItems = pgTable(
  "meeting_action_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    /** Fractional rank within the meeting (idea E); backfilled by migration 0010. */
    rank: rankText("rank").notNull(),
    /** The ticket created from this item (one-click conversion), once converted. */
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    /** When the item was ticked off; converted items follow their ticket's status instead. */
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** The item of the previous meeting this one was copied from; unique, so nothing is carried twice. */
    carriedFromId: uuid("carried_from_id")
      .unique("meeting_action_items_carried_from_unique")
      .references((): AnyPgColumn => meetingActionItems.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("meeting_action_items_meeting_idx").on(t.meetingId), index("meeting_action_items_ticket_idx").on(t.ticketId)],
);

/** Day-of reminder dedupe (idea G): one reminder row per (meeting, attendee). */
export const meetingReminders = pgTable(
  "meeting_reminders",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.userId] })],
);
