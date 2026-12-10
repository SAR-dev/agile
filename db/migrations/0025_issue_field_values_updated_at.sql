CREATE TRIGGER "issue_field_values_set_updated_at" BEFORE UPDATE ON "issue_field_values" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "project_fields_set_updated_at" BEFORE UPDATE ON "project_fields" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "issue_types_set_updated_at" BEFORE UPDATE ON "issue_types" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
