CREATE TYPE "public"."feedback_kind" AS ENUM('bug', 'feature');--> statement-breakpoint
CREATE TYPE "public"."feedback_status" AS ENUM('open', 'planned', 'done', 'declined');--> statement-breakpoint
CREATE TABLE "feedback_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploader_id" uuid NOT NULL,
	"post_id" uuid,
	"reply_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"original_size_bytes" bigint,
	"storage_key" text NOT NULL,
	"status" "attachment_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "feedback_photos_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "feedback_photos_one_parent" CHECK (num_nonnulls("feedback_photos"."post_id", "feedback_photos"."reply_id") <= 1),
	CONSTRAINT "feedback_photos_size_nonneg" CHECK ("feedback_photos"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "feedback_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"kind" "feedback_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" "feedback_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "feedback_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "feedback_votes" (
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_votes_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "feedback_photos" ADD CONSTRAINT "feedback_photos_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_photos" ADD CONSTRAINT "feedback_photos_post_id_feedback_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feedback_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_photos" ADD CONSTRAINT "feedback_photos_reply_id_feedback_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."feedback_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_posts" ADD CONSTRAINT "feedback_posts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_replies" ADD CONSTRAINT "feedback_replies_post_id_feedback_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feedback_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_replies" ADD CONSTRAINT "feedback_replies_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_votes" ADD CONSTRAINT "feedback_votes_post_id_feedback_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feedback_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_votes" ADD CONSTRAINT "feedback_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_photos_post_idx" ON "feedback_photos" USING btree ("post_id") WHERE "feedback_photos"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "feedback_photos_reply_idx" ON "feedback_photos" USING btree ("reply_id") WHERE "feedback_photos"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "feedback_photos_uploader_idx" ON "feedback_photos" USING btree ("uploader_id") WHERE "feedback_photos"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "feedback_photos_unattached_idx" ON "feedback_photos" USING btree ("created_at") WHERE "feedback_photos"."post_id" is null and "feedback_photos"."reply_id" is null;--> statement-breakpoint
CREATE INDEX "feedback_photos_deleted_idx" ON "feedback_photos" USING btree ("deleted_at") WHERE "feedback_photos"."deleted_at" is not null;--> statement-breakpoint
CREATE INDEX "feedback_posts_created_idx" ON "feedback_posts" USING btree ("created_at") WHERE "feedback_posts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "feedback_posts_author_idx" ON "feedback_posts" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "feedback_replies_post_idx" ON "feedback_replies" USING btree ("post_id","created_at") WHERE "feedback_replies"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "feedback_replies_author_idx" ON "feedback_replies" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "feedback_votes_user_idx" ON "feedback_votes" USING btree ("user_id");