CREATE TABLE "page_permissions" (
	"page_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"access" "space_access" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_permissions_page_user_uq" UNIQUE("page_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "inherit_space_access" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "page_permissions" ADD CONSTRAINT "page_permissions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_permissions" ADD CONSTRAINT "page_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_permissions_user_idx" ON "page_permissions" USING btree ("user_id");