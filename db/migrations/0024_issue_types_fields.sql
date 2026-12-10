CREATE TYPE "public"."field_kind" AS ENUM('text', 'number', 'select', 'user', 'date', 'checkbox');--> statement-breakpoint
CREATE TYPE "public"."parent_rule" AS ENUM('none', 'epic_child', 'subtask', 'any');--> statement-breakpoint
CREATE TABLE "issue_field_values" (
	"issue_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"value" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_field_values_issue_id_field_id_pk" PRIMARY KEY("issue_id","field_id")
);
--> statement-breakpoint
CREATE TABLE "project_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"kind" "field_kind" NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"options" jsonb,
	"rank" text COLLATE "C",
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_fields_project_key_uq" UNIQUE("project_id","key")
);
--> statement-breakpoint
CREATE TABLE "issue_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'task' NOT NULL,
	"parent_rule" "parent_rule" NOT NULL,
	"rank" text COLLATE "C",
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_types_workspace_key_uq" UNIQUE("workspace_id","key")
);
--> statement-breakpoint
DROP INDEX "issues_project_status_idx";--> statement-breakpoint
ALTER TABLE "issues" ALTER COLUMN "status_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "type_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_field_id_project_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."project_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_fields" ADD CONSTRAINT "project_fields_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_types" ADD CONSTRAINT "issue_types_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_field_values_field_idx" ON "issue_field_values" USING btree ("field_id");--> statement-breakpoint
CREATE INDEX "project_fields_project_rank_idx" ON "project_fields" USING btree ("project_id","rank");--> statement-breakpoint
CREATE INDEX "issue_types_workspace_rank_idx" ON "issue_types" USING btree ("workspace_id","rank");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_type_id_issue_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."issue_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_project_status_idx" ON "issues" USING btree ("project_id","status_id") WHERE "issues"."deleted_at" is null;--> statement-breakpoint
-- Seed the five default issue types in every existing workspace and backfill `type_id`.
INSERT INTO "issue_types" ("workspace_id", "key", "name", "color", "parent_rule", "rank")
SELECT w.id, v.key, v.name, v.color, v.parent_rule, v.rank
FROM "workspaces" w
CROSS JOIN (VALUES
  ('epic', 'Epic', 'epic', 'none'::parent_rule, 'a0'),
  ('story', 'Story', 'story', 'epic_child'::parent_rule, 'a1'),
  ('task', 'Task', 'task', 'epic_child'::parent_rule, 'a2'),
  ('bug', 'Bug', 'bug', 'epic_child'::parent_rule, 'a3'),
  ('subtask', 'Subtask', 'task', 'subtask'::parent_rule, 'a4')
) AS v(key, name, color, parent_rule, rank);--> statement-breakpoint
UPDATE "issues" i
SET "type_id" = t.id
FROM "projects" p, "issue_types" t
WHERE p.id = i.project_id AND t.workspace_id = p.workspace_id AND t.key = i.type::text;--> statement-breakpoint