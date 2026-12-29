ALTER TABLE "ai_chat_folders" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_chats" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD COLUMN "subject_kind" text;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD COLUMN "subject_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_chat_folders" ADD CONSTRAINT "ai_chat_folders_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_chats_user_subject_idx" ON "ai_chats" USING btree ("user_id","subject_kind","subject_id","updated_at" DESC NULLS LAST) WHERE "ai_chats"."subject_id" is not null;--> statement-breakpoint
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_subject_pair_check" CHECK (("ai_chats"."subject_kind" is null) = ("ai_chats"."subject_id" is null));--> statement-breakpoint
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_subject_kind_check" CHECK ("ai_chats"."subject_kind" in ('ticket', 'page'));