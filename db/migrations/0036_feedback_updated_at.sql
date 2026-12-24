-- Keep feedback_posts.updated_at current with the shared trigger function.
CREATE TRIGGER feedback_posts_set_updated_at BEFORE UPDATE ON "feedback_posts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
