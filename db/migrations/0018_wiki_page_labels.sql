CREATE TABLE "page_labels" (
	"page_id" uuid NOT NULL,
	"label" "citext" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_labels_page_label_uq" UNIQUE("page_id","label")
);
--> statement-breakpoint
ALTER TABLE "page_labels" ADD CONSTRAINT "page_labels_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_labels_label_idx" ON "page_labels" USING btree ("label");