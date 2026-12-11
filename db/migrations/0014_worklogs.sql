ALTER TYPE "public"."issue_event_type" ADD VALUE 'worklog_added';--> statement-breakpoint
ALTER TYPE "public"."issue_event_type" ADD VALUE 'worklog_removed';--> statement-breakpoint
CREATE TABLE "worklogs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"minutes" integer NOT NULL,
	"started_on" date NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "worklogs" ADD CONSTRAINT "worklogs_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worklogs" ADD CONSTRAINT "worklogs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "worklogs_issue_idx" ON "worklogs" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "worklogs_user_idx" ON "worklogs" USING btree ("user_id");