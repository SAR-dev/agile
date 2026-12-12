ALTER TYPE "public"."issue_event_type" ADD VALUE 'checklist_changed';--> statement-breakpoint
CREATE TABLE "issue_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"label" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"rank" text COLLATE "C",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issue_checklist_items" ADD CONSTRAINT "issue_checklist_items_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_checklist_items_issue_rank_idx" ON "issue_checklist_items" USING btree ("issue_id","rank");