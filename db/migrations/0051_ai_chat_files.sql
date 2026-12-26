CREATE TABLE "ai_chat_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"project_id" uuid,
	"user_id" uuid,
	"message_id" uuid,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"extracted_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_chat_files_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "ai_chat_files" ADD CONSTRAINT "ai_chat_files_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_files" ADD CONSTRAINT "ai_chat_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_files" ADD CONSTRAINT "ai_chat_files_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chat_files" ADD CONSTRAINT "ai_chat_files_message_id_ai_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."ai_chat_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chat_files_message_idx" ON "ai_chat_files" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "ai_chat_files_workspace_idx" ON "ai_chat_files" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "ai_chat_files_unsent_idx" ON "ai_chat_files" USING btree ("created_at") WHERE "ai_chat_files"."message_id" is null;