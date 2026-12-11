CREATE TRIGGER "worklogs_set_updated_at" BEFORE UPDATE ON "worklogs" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
ALTER TABLE "worklogs" ADD CONSTRAINT "worklogs_minutes_positive" CHECK ("minutes" > 0 AND "minutes" <= 60000);--> statement-breakpoint
