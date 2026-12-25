import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  inet,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { citext } from "./citext";
import { digestFrequency, notificationType, projectLanding as projectLandingEnum, systemRole, themePreference } from "./enums";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: citext("email").notNull().unique(),
    name: text("name").notNull(),
    avatarKey: text("avatar_key"),
    jobTitle: text("job_title"),
    bio: text("bio"),
    team: text("team"),
    location: text("location"),
    skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
    links: text("links").array().notNull().default(sql`'{}'::text[]`),
    systemRole: systemRole("system_role").notNull().default("user"),
    totpSecretEnc: text("totp_secret_enc"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    totpLastUsedStep: bigint("totp_last_used_step", { mode: "number" }),
    /** OIDC subject for the instance's single SSO provider; null when not linked. */
    oidcSubject: text("oidc_subject"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One linked OIDC subject per user — hand-written in
    // 0021_oidc_subject_unique.sql, declared here so snapshots see it
    // (see db/handwritten-migrations.json).
    uniqueIndex("users_oidc_subject_uq").on(t.oidcSubject).where(sql`${t.oidcSubject} is not null`),
    index("users_last_login_idx").on(t.lastLoginAt),
  ],
);

export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("UTC"),
  /** UI language (`en` or `ja`); null means follow the browser. */
  locale: text("locale"),
  /** UI colour theme: Light, Dark or follow the operating system (System). */
  theme: themePreference("theme").notNull().default("light"),
  emailDigest: digestFrequency("email_digest").notNull().default("off"),
  /** SHA-256 of the personal iCalendar feed token (D7); the plaintext is shown once at rotation. */
  feedTokenHash: text("feed_token_hash").unique(),
  /** Expiry for the current feed token (F12); null means no expiry for legacy rows. */
  feedTokenExpiresAt: timestamp("feed_token_expires_at", { withTimezone: true }),
  /**
   * Where to send a returning user after sign-in (D3). Plain uuids on purpose: referencing
   * workspaces/projects here would make the identity schema import them back, and the read path
   * already has to tolerate stale ids, so it validates membership instead.
   */
  lastWorkspaceId: uuid("last_workspace_id"),
  lastProjectId: uuid("last_project_id"),
  /** Where `/p/KEY` lands for this user (D2): Overview by default, Board for board-first users. */
  projectLanding: projectLandingEnum("project_landing").notNull().default("overview"),
  /** The Day plan first-use notice was confirmed (its visibility text), so it is not shown again. */
  dayPlanNoticeSeen: boolean("day_plan_notice_seen").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    inApp: boolean("in_app").notNull().default(true),
    email: boolean("email").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type] })],
);

export const loginCodes = pgTable(
  "login_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: citext("email").notNull(),
    codeHash: text("code_hash").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    attempts: smallint("attempts").notNull().default(0),
    ip: inet("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_codes_email_created_idx").on(t.email, t.createdAt.desc()), index("login_codes_expires_idx").on(t.expiresAt)],
);

export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("recovery_codes_user_idx").on(t.userId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    mfaPending: boolean("mfa_pending").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    userAgent: text("user_agent"),
    ip: inet("ip"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sessions_expires_idx").on(t.expiresAt),
    // Active sessions per user — hand-written in 0001_initial_schema.sql, declared
    // here so snapshots see it (see db/handwritten-migrations.json).
    index("sessions_active_user_idx").on(t.userId).where(sql`${t.revokedAt} is null`),
    index("sessions_active_seen_idx").on(t.userId, t.lastSeenAt).where(sql`${t.revokedAt} is null`),
  ],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
