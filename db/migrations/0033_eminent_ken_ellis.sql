ALTER TABLE "automation_rules" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "actor_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_disabled_reason_check" CHECK ("automation_rules"."disabled_reason" IN ('actor_left', 'actor_deactivated', 'actor_no_access'));