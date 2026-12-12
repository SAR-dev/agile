ALTER TABLE "automation_rules" ADD COLUMN "last_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "next_run_at" timestamp with time zone;