ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_invited';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_rescheduled';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_reminder';--> statement-breakpoint
CREATE TABLE "meeting_reminders" (
	"meeting_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_reminders_meeting_id_user_id_pk" PRIMARY KEY("meeting_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "assignee_id" uuid;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "rank" text;--> statement-breakpoint
UPDATE "meeting_action_items" mai SET "rank" = sub.rk FROM (SELECT "id", 'a' || lpad((row_number() OVER (PARTITION BY "meeting_id" ORDER BY "created_at", "id") - 1)::text, 6, '0') || 'V' AS rk FROM "meeting_action_items") sub WHERE mai."id" = sub."id";--> statement-breakpoint
ALTER TABLE "meeting_action_items" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "video_url" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "kind" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "meeting_reminders" ADD CONSTRAINT "meeting_reminders_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_reminders" ADD CONSTRAINT "meeting_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;