-- Custom SQL migration file, put your code below! --
-- Generated full-text columns (section 5.6): the `simple` configuration keeps search language-neutral.
ALTER TABLE "issues" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('simple', coalesce("description_text", '')), 'B')
) STORED;--> statement-breakpoint
CREATE INDEX "issues_search_idx" ON "issues" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "issues_title_trgm_idx" ON "issues" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('simple', coalesce("content_text", '')), 'B')
) STORED;--> statement-breakpoint
CREATE INDEX "pages_search_idx" ON "pages" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "pages_title_trgm_idx" ON "pages" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "embeddings_embedding_hnsw_idx" ON "embeddings" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
-- Partial unique indexes (section 5.5)
CREATE UNIQUE INDEX "sprints_one_active_per_project_idx" ON "sprints" ("project_id") WHERE "state" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "invites_one_active_per_email_idx" ON "invites" ("workspace_id", "email") WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sprint_issue_history_open_idx" ON "sprint_issue_history" ("sprint_id", "issue_id") WHERE "removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "sessions_active_user_idx" ON "sessions" ("user_id") WHERE "revoked_at" IS NULL;
