CREATE TYPE "public"."release_state" AS ENUM('planned', 'active', 'released', 'archived');--> statement-breakpoint
CREATE TABLE "project_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"lead_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_components_project_name_uq" UNIQUE("project_id","name")
);
--> statement-breakpoint
CREATE TABLE "project_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"state" "release_state" DEFAULT 'planned' NOT NULL,
	"start_date" date,
	"release_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_releases_project_name_uq" UNIQUE("project_id","name")
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "release_id" uuid;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "component_id" uuid;--> statement-breakpoint
ALTER TABLE "project_components" ADD CONSTRAINT "project_components_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_components" ADD CONSTRAINT "project_components_lead_id_users_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_releases" ADD CONSTRAINT "project_releases_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_components_project_idx" ON "project_components" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_releases_project_state_idx" ON "project_releases" USING btree ("project_id","state");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_release_id_project_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."project_releases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_component_id_project_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."project_components"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_release_idx" ON "issues" USING btree ("release_id") WHERE "issues"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "issues_component_idx" ON "issues" USING btree ("component_id") WHERE "issues"."deleted_at" is null;