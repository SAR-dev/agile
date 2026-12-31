ALTER TYPE "public"."work_plan_source" ADD VALUE 'text';--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD COLUMN "plain_text" text;--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD COLUMN "blocked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD COLUMN "blocked_reason" text;--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD CONSTRAINT "work_plan_items_blocked_reason" CHECK (("work_plan_items"."blocked" = false and "work_plan_items"."blocked_reason" is null) or ("work_plan_items"."blocked" = true and "work_plan_items"."blocked_reason" is not null and char_length(btrim("work_plan_items"."blocked_reason")) between 1 and 200));--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD CONSTRAINT "work_plan_items_plain_text_length" CHECK ("work_plan_items"."plain_text" is null or char_length(btrim("work_plan_items"."plain_text")) between 1 and 200);