CREATE TYPE "public"."todo_source_type" AS ENUM('ticket', 'page', 'comment');--> statement-breakpoint
CREATE TABLE "todos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"body_json" jsonb NOT NULL,
	"source_type" "todo_source_type",
	"source_id" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "todos_source_pair_check" CHECK (("todos"."source_type" IS NULL) = ("todos"."source_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todos_owner_list_idx" ON "todos" USING btree ("workspace_id","user_id","done_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "todos_one_open_per_source_idx" ON "todos" USING btree ("user_id","source_type","source_id") WHERE "todos"."done_at" IS NULL;