ALTER TABLE "issues" ALTER COLUMN "status_id" SET NOT NULL;--> statement-breakpoint
DROP INDEX "issues_project_status_idx";--> statement-breakpoint
CREATE INDEX "issues_project_status_idx" ON "issues" ("project_id", "status_id") WHERE "deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "issues" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE "public"."issue_status";--> statement-breakpoint
-- resolved_at now follows the status category, not the dropped enum column.
CREATE OR REPLACE FUNCTION "public"."issues_set_resolved_at"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  new_category text;
  old_category text;
BEGIN
  SELECT category INTO new_category FROM "public"."statuses" WHERE id = NEW.status_id;
  IF TG_OP = 'INSERT' THEN
    NEW.resolved_at := CASE WHEN new_category = 'done' THEN now() ELSE NULL END;
  ELSE
    SELECT category INTO old_category FROM "public"."statuses" WHERE id = OLD.status_id;
    IF new_category = 'done' AND coalesce(old_category, '') <> 'done' THEN
      NEW.resolved_at := now();
    ELSIF coalesce(new_category, '') <> 'done' THEN
      NEW.resolved_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
