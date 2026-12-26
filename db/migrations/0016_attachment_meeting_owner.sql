ALTER TABLE "attachments" ADD COLUMN "meeting_id" uuid;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_meeting_idx" ON "attachments" USING btree ("meeting_id") WHERE "attachments"."deleted_at" is null;--> statement-breakpoint
-- The single-parent rule (0002) counted ticket, comment and page only, so a row owned by a meeting would
-- have failed it. Same rule, one more owner. Existing rows all have meeting_id null, so they still pass.
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_single_parent_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_single_parent_check" CHECK (num_nonnulls("ticket_id", "comment_id", "page_id", "meeting_id") = 1);
