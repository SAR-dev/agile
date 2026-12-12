ALTER TABLE "pages" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "verified_by_id" uuid;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "review_due_on" date;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_verified_by_id_users_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pages_space_review_idx" ON "pages" USING btree ("space_id","review_due_on") WHERE "pages"."deleted_at" is null and "pages"."archived_at" is null;-- statement-breakpoint
UPDATE "pages" SET "owner_id" = "created_by" WHERE "owner_id" IS NULL;
