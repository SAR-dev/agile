CREATE TABLE "page_daily_views" (
	"page_id" uuid NOT NULL,
	"day" date NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "page_daily_views_page_day_uq" UNIQUE("page_id","day")
);
--> statement-breakpoint
CREATE TABLE "page_reactions" (
	"page_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"emoji" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_reactions_page_user_emoji_uq" UNIQUE("page_id","user_id","emoji")
);
--> statement-breakpoint
ALTER TABLE "page_daily_views" ADD CONSTRAINT "page_daily_views_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_reactions" ADD CONSTRAINT "page_reactions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_reactions" ADD CONSTRAINT "page_reactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_reactions_page_idx" ON "page_reactions" USING btree ("page_id");