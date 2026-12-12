CREATE TYPE "public"."watch_reason" AS ENUM('reporter', 'assignee', 'mentioned', 'commenter', 'manual');--> statement-breakpoint
ALTER TABLE "issue_watchers" ADD COLUMN "reason" "watch_reason" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
UPDATE "issue_watchers" w SET "reason" = 'reporter' FROM "issues" i WHERE i."id" = w."issue_id" AND w."user_id" = i."reporter_id";--> statement-breakpoint
UPDATE "issue_watchers" w SET "reason" = 'assignee' FROM "issues" i WHERE i."id" = w."issue_id" AND w."user_id" = i."assignee_id" AND w."reason" = 'manual';
