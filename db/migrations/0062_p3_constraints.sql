ALTER TABLE "issues" DROP CONSTRAINT "issues_parent_id_issues_id_fk";
--> statement-breakpoint
ALTER TABLE "pages" DROP CONSTRAINT "pages_parent_id_pages_id_fk";
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_parent_id_issues_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."issues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_parent_id_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_deleted_idx" ON "attachments" USING btree ("deleted_at") WHERE "attachments"."deleted_at" is not null;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_trigger_check" CHECK ("automation_rules"."trigger" IN ('issue.created', 'issue.status_changed', 'issue.assigned', 'due_date_approaching', 'schedule', 'manual', 'pr.opened', 'pr.ready', 'pr.merged', 'pr.closed', 'pr.checks_failed', 'webhook.received'));--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_conditions_array" CHECK (jsonb_typeof("automation_rules"."conditions") = 'array');--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_actions_array" CHECK (jsonb_typeof("automation_rules"."actions") = 'array');--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_trigger_check" CHECK ("automation_runs"."trigger" IN ('issue.created', 'issue.status_changed', 'issue.assigned', 'due_date_approaching', 'schedule', 'manual', 'pr.opened', 'pr.ready', 'pr.merged', 'pr.closed', 'pr.checks_failed', 'webhook.received'));--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_status_check" CHECK ("automation_runs"."status" IN ('succeeded', 'failed', 'partial'));--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_detail_object_check" CHECK (jsonb_typeof("automation_runs"."detail") = 'object');--> statement-breakpoint
ALTER TABLE "integration_endpoints" ADD CONSTRAINT "integration_endpoints_provider_check" CHECK ("integration_endpoints"."provider" IN ('github', 'gitlab', 'gitea', 'forgejo', 'generic'));--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_provider_check" CHECK ("issue_dev_links"."provider" IN ('github', 'gitlab', 'gitea', 'forgejo', 'generic'));--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_kind_check" CHECK ("issue_dev_links"."kind" IN ('branch', 'pr', 'mr', 'commit', 'deployment'));--> statement-breakpoint
ALTER TABLE "issue_dev_links" ADD CONSTRAINT "issue_dev_links_state_check" CHECK ("issue_dev_links"."state" IN ('open', 'draft', 'merged', 'closed', 'active', 'failed', 'success', 'unknown'));--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_status_check" CHECK ("webhook_deliveries"."status" IN ('pending', 'delivered', 'failed'));--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_payload_object_check" CHECK (jsonb_typeof("webhook_deliveries"."payload") = 'object');--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_nonneg" CHECK ("attachments"."size_bytes" >= 0);--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_number_positive" CHECK ("issues"."number" >= 1);--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_estimate_nonneg" CHECK ("issues"."estimate" is null or "issues"."estimate" >= 0);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cycle_weeks_range" CHECK ("projects"."cycle_weeks" between 1 and 12);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_next_issue_number_positive" CHECK ("projects"."next_issue_number" >= 1);--> statement-breakpoint
ALTER TABLE "page_daily_views" ADD CONSTRAINT "page_daily_views_nonneg" CHECK ("page_daily_views"."views" >= 0);--> statement-breakpoint
ALTER TABLE "status_transitions" ADD CONSTRAINT "status_transitions_required_fields_array" CHECK (jsonb_typeof("status_transitions"."required_fields") = 'array');--> statement-breakpoint
-- Hand-written additions (schema cannot express these; see db/handwritten-migrations.json):
-- set_updated_at triggers for tables that never got one (P3 data item 1).
CREATE TRIGGER "spaces_set_updated_at" BEFORE UPDATE ON "spaces" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "statuses_set_updated_at" BEFORE UPDATE ON "statuses" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "status_transitions_set_updated_at" BEFORE UPDATE ON "status_transitions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "project_templates_set_updated_at" BEFORE UPDATE ON "project_templates" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "issue_templates_set_updated_at" BEFORE UPDATE ON "issue_templates" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "project_access_requests_set_updated_at" BEFORE UPDATE ON "project_access_requests" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "integration_endpoints_set_updated_at" BEFORE UPDATE ON "integration_endpoints" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "issue_dev_links_set_updated_at" BEFORE UPDATE ON "issue_dev_links" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "issue_checklist_items_set_updated_at" BEFORE UPDATE ON "issue_checklist_items" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- Resolved-at maintenance only needs to run when the status actually changes.
DROP TRIGGER "issues_resolved_at" ON "issues";--> statement-breakpoint
CREATE TRIGGER "issues_resolved_at" BEFORE INSERT OR UPDATE OF "status_id" ON "issues" FOR EACH ROW EXECUTE FUNCTION "public"."issues_set_resolved_at"();--> statement-breakpoint
-- An attachment must have exactly one parent (was <= 1 in 0003).
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_single_parent_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_single_parent_check" CHECK (num_nonnulls("issue_id", "comment_id", "page_id") = 1);--> statement-breakpoint
-- Symmetric link types cannot exist in both directions at once.
CREATE UNIQUE INDEX "issue_links_symmetric_pair_uq" ON "issue_links" ("type", LEAST("source_issue_id", "target_issue_id"), GREATEST("source_issue_id", "target_issue_id")) WHERE "type" IN ('blocks', 'duplicates');--> statement-breakpoint
-- Pin trigger function search paths (invoker-rights hardening).
ALTER FUNCTION "public"."set_updated_at"() SET search_path = pg_catalog, public;--> statement-breakpoint
ALTER FUNCTION "public"."comments_validate_reply"() SET search_path = pg_catalog, public;--> statement-breakpoint
ALTER FUNCTION "public"."issues_set_resolved_at"() SET search_path = pg_catalog, public;--> statement-breakpoint
ALTER FUNCTION "public"."issues_validate_parent"() SET search_path = pg_catalog, public;--> statement-breakpoint
ALTER FUNCTION "public"."pages_validate_parent"() SET search_path = pg_catalog, public;
