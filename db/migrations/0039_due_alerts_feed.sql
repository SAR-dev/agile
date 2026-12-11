ALTER TYPE "public"."notification_type" ADD VALUE 'due_soon';--> statement-breakpoint
CREATE TABLE "issue_due_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"due_date" date NOT NULL,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_due_alerts_user_issue_due_uq" UNIQUE("user_id","issue_id","due_date")
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "feed_token_hash" text;--> statement-breakpoint
ALTER TABLE "issue_due_alerts" ADD CONSTRAINT "issue_due_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_due_alerts" ADD CONSTRAINT "issue_due_alerts_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_due_alerts_issue_idx" ON "issue_due_alerts" USING btree ("issue_id");--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_feed_token_hash_unique" UNIQUE("feed_token_hash");