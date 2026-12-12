ALTER TYPE "public"."issue_event_type" ADD VALUE 'dev_link_added';--> statement-breakpoint
ALTER TYPE "public"."issue_event_type" ADD VALUE 'dev_link_updated';--> statement-breakpoint
CREATE TABLE "issue_dev_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"state" text DEFAULT 'unknown' NOT NULL,
	"detail" jsonb,
	"created_by" uuid,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_dev_links_provider_external_issue_uq" UNIQUE("provider","external_id","issue_id")
);
--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_dev_links_issue_seen_idx" ON "issue_dev_links" USING btree ("issue_id","last_seen_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "issue_dev_links_workspace_idx" ON "issue_dev_links" USING btree ("workspace_id");