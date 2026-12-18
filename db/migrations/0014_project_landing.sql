CREATE TYPE "public"."project_landing" AS ENUM('overview', 'board');--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "project_landing" "project_landing" DEFAULT 'overview' NOT NULL;