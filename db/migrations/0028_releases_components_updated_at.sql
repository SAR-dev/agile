CREATE TRIGGER "project_releases_set_updated_at" BEFORE UPDATE ON "project_releases" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "project_components_set_updated_at" BEFORE UPDATE ON "project_components" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
