-- Phase 10 (AI assistant) is out of scope. Drop its tables for databases that
-- already applied 0000-0004; the statements are no-ops on fresh installs.
DROP TABLE IF EXISTS "embeddings" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "ai_summaries" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "ai_requests" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "ai_settings" CASCADE;--> statement-breakpoint
DROP TYPE IF EXISTS "public"."embedding_source";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."ai_feature";--> statement-breakpoint
DROP EXTENSION IF EXISTS "vector";
