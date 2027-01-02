CREATE TABLE "meeting_recurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"frequency" text NOT NULL,
	"ends_on" date,
	"occurrence_count" integer,
	"time_zone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_recurrences_id_workspace_unique" UNIQUE("id","workspace_id"),
	CONSTRAINT "meeting_recurrences_frequency_check" CHECK ("meeting_recurrences"."frequency" in ('daily', 'weekly', 'monthly')),
	CONSTRAINT "meeting_recurrences_end_check" CHECK (("meeting_recurrences"."ends_on" is null) <> ("meeting_recurrences"."occurrence_count" is null))
);
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "recurrence_id" uuid;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "occurrence_date" date;--> statement-breakpoint
ALTER TABLE "meeting_recurrences" ADD CONSTRAINT "meeting_recurrences_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_recurrence_workspace_fk" FOREIGN KEY ("recurrence_id","workspace_id") REFERENCES "public"."meeting_recurrences"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_recurrence_occurrence_unique" UNIQUE("recurrence_id","occurrence_date");--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_occurrence_check" CHECK (("meetings"."recurrence_id" is null) = ("meetings"."occurrence_date" is null));