CREATE TABLE "places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity" integer,
	"note" text,
	"archived_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "places_id_workspace_unique" UNIQUE("id","workspace_id"),
	CONSTRAINT "places_capacity_check" CHECK ("places"."capacity" is null or "places"."capacity" > 0)
);
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "place_id" uuid;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "booked_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "booked_to" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "places_active_name_unique" ON "places" USING btree ("workspace_id",lower("name")) WHERE "places"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_place_workspace_fk" FOREIGN KEY ("place_id","workspace_id") REFERENCES "public"."places"("id","workspace_id") ON DELETE no action ON UPDATE no action;