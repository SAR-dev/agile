DROP INDEX "page_reactions_page_idx";--> statement-breakpoint
DROP INDEX "attachments_issue_idx";--> statement-breakpoint
DROP INDEX "attachments_comment_idx";--> statement-breakpoint
DROP INDEX "attachments_page_idx";--> statement-breakpoint
DROP INDEX "attachments_workspace_idx";--> statement-breakpoint
DROP INDEX "comments_issue_created_idx";--> statement-breakpoint
DROP INDEX "worklogs_issue_idx";--> statement-breakpoint
DROP INDEX "page_comments_page_created_idx";--> statement-breakpoint
DROP INDEX "pages_space_parent_rank_idx";--> statement-breakpoint
CREATE INDEX "api_tokens_revoked_last_used_idx" ON "api_tokens" USING btree ("revoked_at","last_used_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_status_created_idx" ON "webhook_deliveries" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sessions_active_seen_idx" ON "sessions" USING btree ("user_id","last_seen_at") WHERE "sessions"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "users_last_login_idx" ON "users" USING btree ("last_login_at");--> statement-breakpoint
CREATE INDEX "issue_events_type_issue_created_idx" ON "issue_events" USING btree ("type","issue_id","created_at");--> statement-breakpoint
CREATE INDEX "saved_filters_user_workspace_created_idx" ON "saved_filters" USING btree ("user_id","workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_workspace_created_idx" ON "notifications" USING btree ("user_id","workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "sprint_issue_history_sprint_added_idx" ON "sprint_issue_history" USING btree ("sprint_id","added_at");--> statement-breakpoint
CREATE INDEX "attachments_issue_idx" ON "attachments" USING btree ("issue_id") WHERE "attachments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "attachments_comment_idx" ON "attachments" USING btree ("comment_id") WHERE "attachments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "attachments_page_idx" ON "attachments" USING btree ("page_id") WHERE "attachments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "attachments_workspace_idx" ON "attachments" USING btree ("workspace_id") WHERE "attachments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "comments_issue_created_idx" ON "comments" USING btree ("issue_id","created_at") WHERE "comments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "worklogs_issue_idx" ON "worklogs" USING btree ("issue_id","started_on","created_at");--> statement-breakpoint
CREATE INDEX "page_comments_page_created_idx" ON "page_comments" USING btree ("page_id","created_at") WHERE "page_comments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "pages_space_parent_rank_idx" ON "pages" USING btree ("space_id","parent_id","rank") WHERE "pages"."deleted_at" is null;