CREATE INDEX "admin_audit_action_created_idx" ON "admin_audit" USING btree ("action","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "automation_rules_trigger_workspace_idx" ON "automation_rules" USING btree ("trigger","workspace_id") WHERE "automation_rules"."enabled" = true;--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "issues_status_idx" ON "issues" USING btree ("status_id") WHERE "issues"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "issues_type_idx" ON "issues" USING btree ("type_id") WHERE "issues"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "issues_due_idx" ON "issues" USING btree ("due_date") WHERE "issues"."deleted_at" is null and "issues"."due_date" is not null;