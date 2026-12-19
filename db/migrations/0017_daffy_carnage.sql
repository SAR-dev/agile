CREATE TABLE "page_backlinks" (
	"source_page_id" uuid NOT NULL,
	"target_page_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_backlinks_source_page_id_target_page_id_pk" PRIMARY KEY("source_page_id","target_page_id")
);
--> statement-breakpoint
ALTER TABLE "page_backlinks" ADD CONSTRAINT "page_backlinks_source_page_id_pages_id_fk" FOREIGN KEY ("source_page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_backlinks" ADD CONSTRAINT "page_backlinks_target_page_id_pages_id_fk" FOREIGN KEY ("target_page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_backlinks_target_idx" ON "page_backlinks" USING btree ("target_page_id");