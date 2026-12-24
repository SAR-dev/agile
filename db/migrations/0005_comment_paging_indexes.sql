DROP INDEX "comments_ticket_created_idx";--> statement-breakpoint
DROP INDEX "comments_parent_idx";--> statement-breakpoint
CREATE INDEX "comments_root_page_idx" ON "comments" USING btree ("ticket_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "comments"."parent_comment_id" is null;--> statement-breakpoint
CREATE INDEX "comments_parent_page_idx" ON "comments" USING btree ("parent_comment_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);