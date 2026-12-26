CREATE TABLE "ai_chat_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"emoji" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_chats" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD COLUMN "emoji" text;--> statement-breakpoint
ALTER TABLE "ai_chat_folders" ADD CONSTRAINT "ai_chat_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_folders" ADD CONSTRAINT "ai_chat_folders_project_same_workspace" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chat_folders_user_project_idx" ON "ai_chat_folders" USING btree ("user_id","project_id");--> statement-breakpoint
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_folder_id_ai_chat_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."ai_chat_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chats_folder_idx" ON "ai_chats" USING btree ("folder_id");