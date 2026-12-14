-- Declare in the Drizzle schema the partial indexes that were originally
-- hand-written (0002_search.sql, 0021_oidc_subject_unique.sql), so
-- snapshots describe the real database and `drizzle-kit generate` stays
-- empty. The objects already exist on migrated databases, hence
-- IF NOT EXISTS: this migration only records them in the snapshot.
CREATE INDEX IF NOT EXISTS "sessions_active_user_idx" ON "sessions" USING btree ("user_id") WHERE "sessions"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_oidc_subject_uq" ON "users" USING btree ("oidc_subject") WHERE "users"."oidc_subject" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sprint_issue_history_open_idx" ON "sprint_issue_history" USING btree ("sprint_id","issue_id") WHERE "sprint_issue_history"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invites_one_active_per_email_idx" ON "invites" USING btree ("workspace_id","email") WHERE "invites"."accepted_at" is null and "invites"."revoked_at" is null;
