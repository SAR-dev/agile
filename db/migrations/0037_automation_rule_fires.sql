CREATE TABLE "automation_rule_fires" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"due_date" date NOT NULL,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_rule_fires_rule_issue_due_uq" UNIQUE("rule_id","issue_id","due_date")
);
--> statement-breakpoint
ALTER TABLE "automation_rule_fires" ADD CONSTRAINT "automation_rule_fires_rule_id_automation_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."automation_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_rule_fires" ADD CONSTRAINT "automation_rule_fires_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_rule_fires_issue_idx" ON "automation_rule_fires" USING btree ("issue_id");