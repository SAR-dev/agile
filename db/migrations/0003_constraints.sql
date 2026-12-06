-- Custom SQL migration file, put your code below! --
-- CHECK constraints (section 5.5)
ALTER TABLE "projects" ADD CONSTRAINT "projects_key_format_check" CHECK ("key" ~ '^[A-Z][A-Z0-9]{1,9}$');--> statement-breakpoint
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_dates_check" CHECK ("end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date");--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_default_access_check" CHECK ("default_access" <> 'admin');--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_epic_no_parent_check" CHECK ("type" <> 'epic' OR "parent_id" IS NULL);--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_subtask_has_parent_check" CHECK ("type" <> 'subtask' OR "parent_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_no_self_parent_check" CHECK ("parent_id" <> "id");--> statement-breakpoint
ALTER TABLE "issue_links" ADD CONSTRAINT "issue_links_no_self_check" CHECK ("source_issue_id" <> "target_issue_id");--> statement-breakpoint
ALTER TABLE "issue_links" ADD CONSTRAINT "issue_links_relates_canonical_check" CHECK ("type" <> 'relates' OR "source_issue_id" < "target_issue_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_single_parent_check" CHECK (num_nonnulls("issue_id", "comment_id", "page_id") <= 1);--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_cap_check" CHECK ("size_bytes" <= 26214400);--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_status_check" CHECK ("status" IN ('ok', 'error', 'blocked_budget', 'blocked_rate'));--> statement-breakpoint
ALTER TABLE "ai_requests" ADD CONSTRAINT "ai_requests_rating_check" CHECK ("rating" IS NULL OR "rating" IN (-1, 1));--> statement-breakpoint
ALTER TABLE "ai_summaries" ADD CONSTRAINT "ai_summaries_target_type_check" CHECK ("target_type" IN ('issue', 'page', 'sprint'));--> statement-breakpoint
-- pages.current_version_id is a deferrable FK so a page and its first version can be published together.
ALTER TABLE "pages" ADD CONSTRAINT "pages_current_version_id_page_versions_id_fk" FOREIGN KEY ("current_version_id") REFERENCES "public"."page_versions"("id") ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
-- Shared updated_at maintenance (section 5.5)
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_set_updated_at" BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "workspaces_set_updated_at" BEFORE UPDATE ON "workspaces" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "projects_set_updated_at" BEFORE UPDATE ON "projects" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "sprints_set_updated_at" BEFORE UPDATE ON "sprints" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "issues_set_updated_at" BEFORE UPDATE ON "issues" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "pages_set_updated_at" BEFORE UPDATE ON "pages" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "page_drafts_set_updated_at" BEFORE UPDATE ON "page_drafts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "ai_settings_set_updated_at" BEFORE UPDATE ON "ai_settings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
CREATE TRIGGER "embeddings_set_updated_at" BEFORE UPDATE ON "embeddings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- Parent type and project rules for issues
CREATE OR REPLACE FUNCTION issues_validate_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_type public.issue_type;
  parent_project uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'an issue cannot be its own parent';
  END IF;
  SELECT "type", "project_id" INTO parent_type, parent_project FROM "public"."issues" WHERE "id" = NEW.parent_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent issue % does not exist', NEW.parent_id;
  END IF;
  IF parent_project IS DISTINCT FROM NEW.project_id THEN
    RAISE EXCEPTION 'parent issue must be in the same project';
  END IF;
  IF NEW.type = 'epic' THEN
    RAISE EXCEPTION 'an epic cannot have a parent';
  END IF;
  IF NEW.type = 'subtask' THEN
    IF parent_type NOT IN ('story', 'task', 'bug') THEN
      RAISE EXCEPTION 'a subtask parent must be a story, task or bug';
    END IF;
  ELSIF parent_type <> 'epic' THEN
    RAISE EXCEPTION 'a story, task or bug parent must be an epic';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "issues_validate_parent" BEFORE INSERT OR UPDATE OF "parent_id", "type", "project_id" ON "issues" FOR EACH ROW EXECUTE FUNCTION issues_validate_parent();--> statement-breakpoint
-- resolved_at follows status
CREATE OR REPLACE FUNCTION issues_set_resolved_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.resolved_at := CASE WHEN NEW.status = 'done' THEN now() ELSE NULL END;
  ELSIF NEW.status = 'done' AND OLD.status <> 'done' THEN
    NEW.resolved_at := now();
  ELSIF NEW.status <> 'done' THEN
    NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "issues_resolved_at" BEFORE INSERT OR UPDATE ON "issues" FOR EACH ROW EXECUTE FUNCTION issues_set_resolved_at();--> statement-breakpoint
-- One level of replies, in the same thread
CREATE OR REPLACE FUNCTION comments_validate_reply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_record record;
BEGIN
  IF NEW.parent_comment_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'comments' THEN
    SELECT "parent_comment_id", "issue_id" INTO parent_record FROM "public"."comments" WHERE "id" = NEW.parent_comment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'parent comment does not exist';
    END IF;
    IF parent_record.parent_comment_id IS NOT NULL THEN
      RAISE EXCEPTION 'replies are only one level deep';
    END IF;
    IF parent_record.issue_id IS DISTINCT FROM NEW.issue_id THEN
      RAISE EXCEPTION 'reply must belong to the same issue';
    END IF;
  ELSE
    SELECT "parent_comment_id", "page_id" INTO parent_record FROM "public"."page_comments" WHERE "id" = NEW.parent_comment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'parent page comment does not exist';
    END IF;
    IF parent_record.parent_comment_id IS NOT NULL THEN
      RAISE EXCEPTION 'replies are only one level deep';
    END IF;
    IF parent_record.page_id IS DISTINCT FROM NEW.page_id THEN
      RAISE EXCEPTION 'reply must belong to the same page';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "comments_validate_reply" BEFORE INSERT OR UPDATE OF "parent_comment_id", "issue_id" ON "comments" FOR EACH ROW EXECUTE FUNCTION comments_validate_reply();--> statement-breakpoint
CREATE TRIGGER "page_comments_validate_reply" BEFORE INSERT OR UPDATE OF "parent_comment_id", "page_id" ON "page_comments" FOR EACH ROW EXECUTE FUNCTION comments_validate_reply();--> statement-breakpoint
-- A page parent must live in the same space
CREATE OR REPLACE FUNCTION pages_validate_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_space uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'a page cannot be its own parent';
  END IF;
  SELECT "space_id" INTO parent_space FROM "public"."pages" WHERE "id" = NEW.parent_id;
  IF parent_space IS NULL THEN
    RAISE EXCEPTION 'parent page does not exist';
  END IF;
  IF parent_space IS DISTINCT FROM NEW.space_id THEN
    RAISE EXCEPTION 'page parent must be in the same space';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "pages_validate_parent" BEFORE INSERT OR UPDATE OF "parent_id", "space_id" ON "pages" FOR EACH ROW EXECUTE FUNCTION pages_validate_parent();
