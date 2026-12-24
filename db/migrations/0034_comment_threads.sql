ALTER TYPE "public"."ticket_event_type" ADD VALUE 'comment_resolved';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'comment_reopened';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'comment_pinned';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'comment_unpinned';--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "resolved_by" uuid;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "pinned_by" uuid;--> statement-breakpoint
ALTER TABLE "page_comments" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "page_comments" ADD COLUMN "pinned_by" uuid;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_pinned_by_users_id_fk" FOREIGN KEY ("pinned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_comments" ADD CONSTRAINT "page_comments_pinned_by_users_id_fk" FOREIGN KEY ("pinned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_closed_root_idx" ON "comments" USING btree ("ticket_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "comments"."resolved_at" is not null and "comments"."parent_comment_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "comments_one_pin_idx" ON "comments" USING btree ("ticket_id") WHERE "comments"."pinned_at" is not null and "comments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "page_comments_closed_root_idx" ON "page_comments" USING btree ("page_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "page_comments"."resolved_at" is not null and "page_comments"."parent_comment_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "page_comments_one_pin_idx" ON "page_comments" USING btree ("page_id") WHERE "page_comments"."pinned_at" is not null and "page_comments"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_resolved_root_check" CHECK ("comments"."resolved_at" is null or "comments"."parent_comment_id" is null);--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_pinned_root_check" CHECK ("comments"."pinned_at" is null or "comments"."parent_comment_id" is null);--> statement-breakpoint
ALTER TABLE "page_comments" ADD CONSTRAINT "page_comments_resolved_root_check" CHECK ("page_comments"."resolved_at" is null or "page_comments"."parent_comment_id" is null);--> statement-breakpoint
ALTER TABLE "page_comments" ADD CONSTRAINT "page_comments_pinned_root_check" CHECK ("page_comments"."pinned_at" is null or "page_comments"."parent_comment_id" is null);