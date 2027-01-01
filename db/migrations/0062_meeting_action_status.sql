ALTER TABLE "meeting_action_items" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "carried_from_id" uuid;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_carried_from_id_meeting_action_items_id_fk" FOREIGN KEY ("carried_from_id") REFERENCES "public"."meeting_action_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_carried_from_unique" UNIQUE("carried_from_id");