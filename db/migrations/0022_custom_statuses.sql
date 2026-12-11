CREATE TYPE "public"."status_category" AS ENUM('todo', 'doing', 'done');--> statement-breakpoint
CREATE TABLE "statuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" "status_category" NOT NULL,
	"color" text DEFAULT 'todo' NOT NULL,
	"rank" text COLLATE "C",
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "statuses_workspace_key_uq" UNIQUE("workspace_id","key")
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "status_id" uuid;--> statement-breakpoint
ALTER TABLE "statuses" ADD CONSTRAINT "statuses_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "statuses_workspace_rank_idx" ON "statuses" USING btree ("workspace_id","rank");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_status_id_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."statuses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- Seed the three default statuses in every existing workspace and backfill issues.
INSERT INTO "statuses" ("workspace_id", "key", "name", "category", "color", "rank")
SELECT w.id, v.key, v.name, v.category, v.color, v.rank
FROM "workspaces" w
CROSS JOIN (VALUES
  ('todo', 'To do', 'todo'::status_category, 'todo', 'a0'),
  ('in_progress', 'In progress', 'doing'::status_category, 'progress', 'a1'),
  ('done', 'Done', 'done'::status_category, 'done', 'a2')
) AS v(key, name, category, color, rank);--> statement-breakpoint
UPDATE "issues" i
SET "status_id" = s.id
FROM "projects" p, "statuses" s
WHERE p.id = i.project_id AND s.workspace_id = p.workspace_id AND s.key = i.status::text;--> statement-breakpoint