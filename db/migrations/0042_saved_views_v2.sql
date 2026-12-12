ALTER TABLE "saved_filters" DROP CONSTRAINT "saved_filters_user_project_name_uq";--> statement-breakpoint
ALTER TABLE "saved_filters" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_filters_user_project_name_uq" ON "saved_filters" USING btree ("user_id","project_id","name") WHERE "saved_filters"."project_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_filters_user_workspace_name_uq" ON "saved_filters" USING btree ("user_id","workspace_id","name") WHERE "saved_filters"."project_id" is null;