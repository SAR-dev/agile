ALTER TABLE "issues" ADD COLUMN "in_triage" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "triage_snoozed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "triaged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "triage_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "triage_require_priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "triage_assignee_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "triage_rotation_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "issues_triage_idx" ON "issues" USING btree ("project_id","created_at") WHERE "issues"."deleted_at" is null and "issues"."in_triage" = true;