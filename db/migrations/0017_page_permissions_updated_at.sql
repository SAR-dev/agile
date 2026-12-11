CREATE TRIGGER "page_permissions_set_updated_at" BEFORE UPDATE ON "page_permissions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
