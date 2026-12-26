CREATE TABLE "ai_chat_references" (
	"chat_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_chat_references_chat_id_kind_target_id_pk" PRIMARY KEY("chat_id","kind","target_id"),
	CONSTRAINT "ai_chat_references_kind_check" CHECK ("ai_chat_references"."kind" in ('ticket', 'page'))
);
--> statement-breakpoint
ALTER TABLE "ai_chat_messages" ADD COLUMN "reference_ids" jsonb;--> statement-breakpoint
ALTER TABLE "ai_chat_references" ADD CONSTRAINT "ai_chat_references_chat_id_ai_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."ai_chats"("id") ON DELETE cascade ON UPDATE no action;