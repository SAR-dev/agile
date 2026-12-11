ALTER TABLE "projects" ADD COLUMN "cycle_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cycle_weeks" integer DEFAULT 2 NOT NULL;