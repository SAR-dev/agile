CREATE TYPE "public"."work_plan_source" AS ENUM('ticket', 'page', 'comment', 'page_comment', 'meeting');--> statement-breakpoint
CREATE TYPE "public"."work_plan_status" AS ENUM('planned', 'done', 'dropped');--> statement-breakpoint
CREATE TABLE "work_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"source_type" "work_plan_source" NOT NULL,
	"source_id" uuid NOT NULL,
	"status" "work_plan_status" DEFAULT 'planned' NOT NULL,
	"rank" text NOT NULL,
	"note" text,
	"hidden_from_others" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_item_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD CONSTRAINT "work_plan_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_plan_items" ADD CONSTRAINT "work_plan_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_plan_item_id_work_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."work_plan_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "work_plan_items_one_per_source_idx" ON "work_plan_items" USING btree ("user_id","workspace_id","day","source_type","source_id");--> statement-breakpoint
CREATE INDEX "work_plan_items_day_idx" ON "work_plan_items" USING btree ("workspace_id","user_id","day","rank");--> statement-breakpoint
CREATE INDEX "work_plan_items_source_idx" ON "work_plan_items" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "work_sessions_running_per_item_idx" ON "work_sessions" USING btree ("plan_item_id") WHERE "work_sessions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "work_sessions_user_time_idx" ON "work_sessions" USING btree ("workspace_id","user_id","started_at");