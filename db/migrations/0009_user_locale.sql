ALTER TABLE "user_settings" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "invites" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('en', 'ja'));--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('en', 'ja'));
