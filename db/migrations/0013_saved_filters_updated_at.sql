CREATE TRIGGER "saved_filters_set_updated_at" BEFORE UPDATE ON "saved_filters" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
