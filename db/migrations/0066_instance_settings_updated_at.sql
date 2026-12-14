CREATE TRIGGER "instance_settings_set_updated_at" BEFORE UPDATE ON "instance_settings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
