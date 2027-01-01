CREATE TABLE "workflow_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"type_id" uuid,
	"workflow_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_assignments_project_type_uq" UNIQUE NULLS NOT DISTINCT("project_id","type_id")
);
--> statement-breakpoint
CREATE TABLE "workflow_statuses" (
	"workflow_id" uuid NOT NULL,
	"status_id" uuid NOT NULL,
	"rank" text COLLATE "C" DEFAULT 'a0' NOT NULL,
	CONSTRAINT "workflow_statuses_workflow_id_status_id_pk" PRIMARY KEY("workflow_id","status_id")
);
--> statement-breakpoint
CREATE TABLE "workflow_transitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workflow_id" uuid NOT NULL,
	"from_status_id" uuid,
	"to_status_id" uuid NOT NULL,
	"name" text,
	"conditions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_transitions_edge_uq" UNIQUE NULLS NOT DISTINCT("workflow_id","from_status_id","to_status_id"),
	CONSTRAINT "workflow_transitions_no_self" CHECK ("workflow_transitions"."from_status_id" is distinct from "workflow_transitions"."to_status_id"),
	CONSTRAINT "workflow_transitions_conditions_object" CHECK (jsonb_typeof("workflow_transitions"."conditions") = 'object')
);
--> statement-breakpoint
CREATE TABLE "workflows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"legacy_type_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflows_legacy_type_uq" UNIQUE("legacy_type_id")
);
--> statement-breakpoint
ALTER TABLE "workflow_assignments" ADD CONSTRAINT "workflow_assignments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_assignments" ADD CONSTRAINT "workflow_assignments_type_id_ticket_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."ticket_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_assignments" ADD CONSTRAINT "workflow_assignments_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_statuses" ADD CONSTRAINT "workflow_statuses_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_statuses" ADD CONSTRAINT "workflow_statuses_status_id_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."statuses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_from_fk" FOREIGN KEY ("workflow_id","from_status_id") REFERENCES "public"."workflow_statuses"("workflow_id","status_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_to_fk" FOREIGN KEY ("workflow_id","to_status_id") REFERENCES "public"."workflow_statuses"("workflow_id","status_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_legacy_type_id_ticket_types_id_fk" FOREIGN KEY ("legacy_type_id") REFERENCES "public"."ticket_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workflow_assignments_type_idx" ON "workflow_assignments" USING btree ("type_id");--> statement-breakpoint
CREATE INDEX "workflow_assignments_workflow_idx" ON "workflow_assignments" USING btree ("workflow_id");--> statement-breakpoint
CREATE INDEX "workflow_statuses_status_idx" ON "workflow_statuses" USING btree ("status_id");--> statement-breakpoint
CREATE INDEX "workflow_transitions_from_idx" ON "workflow_transitions" USING btree ("workflow_id","from_status_id");--> statement-breakpoint
CREATE INDEX "workflow_transitions_to_idx" ON "workflow_transitions" USING btree ("workflow_id","to_status_id");--> statement-breakpoint
CREATE INDEX "workflows_workspace_idx" ON "workflows" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workflows_one_default_idx" ON "workflows" USING btree ("workspace_id") WHERE "workflows"."is_default";