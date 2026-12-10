CREATE TRIGGER "webhook_subscriptions_set_updated_at" BEFORE UPDATE ON "webhook_subscriptions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "webhook_deliveries_set_updated_at" BEFORE UPDATE ON "webhook_deliveries" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "automation_rules_set_updated_at" BEFORE UPDATE ON "automation_rules" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
