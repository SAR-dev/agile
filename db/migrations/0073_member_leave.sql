CREATE TABLE "member_leave" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_leave_range_check" CHECK ("member_leave"."ends_on" >= "member_leave"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "member_leave" ADD CONSTRAINT "member_leave_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_leave" ADD CONSTRAINT "member_leave_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_leave_workspace_user_idx" ON "member_leave" USING btree ("workspace_id","user_id","ends_on");