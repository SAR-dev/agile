-- Meetings move from projects to workspaces. A meeting now belongs to a workspace and may carry an
-- optional project tag. Nothing is archived or deleted here (0021 archives the legacy rows).
--
-- Hand-edited after `drizzle-kit generate`: the generated `ADD COLUMN ... NOT NULL` cannot run on a
-- table that already has rows, so the column is added nullable, backfilled from each meeting's
-- project, and only then constrained.
ALTER TABLE "meetings" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
UPDATE "meetings" AS m SET "workspace_id" = p."workspace_id" FROM "projects" AS p WHERE p."id" = m."project_id";--> statement-breakpoint
ALTER TABLE "meetings" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "meetings" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "meetings" DROP CONSTRAINT "meetings_project_id_projects_id_fk";--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meetings_workspace_date_idx" ON "meetings" USING btree ("workspace_id","meeting_date");
