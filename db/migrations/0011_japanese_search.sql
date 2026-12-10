-- Japanese text has no word boundaries for the `simple` text search configuration,
-- so body matches fall back to ILIKE, backed by trigram indexes. Title trigram
-- indexes already exist (0002_search.sql); pg_trgm is installed since 0000.
CREATE INDEX "issues_description_trgm_idx" ON "issues" USING gin ("description_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pages_content_trgm_idx" ON "pages" USING gin ("content_text" gin_trgm_ops);
