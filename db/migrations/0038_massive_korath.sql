CREATE TYPE "public"."theme_preference" AS ENUM('light', 'dark', 'system');--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "theme" "theme_preference" DEFAULT 'light' NOT NULL;