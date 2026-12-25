-- Development-phase destructive reset of NULL ranks before making them NOT NULL.
UPDATE "project_fields" SET "rank" = 'a0' WHERE "rank" IS NULL;--> statement-breakpoint
UPDATE "pages" SET "rank" = 'a0' WHERE "rank" IS NULL;--> statement-breakpoint
UPDATE "statuses" SET "rank" = 'a0' WHERE "rank" IS NULL;--> statement-breakpoint
UPDATE "ticket_types" SET "rank" = 'a0' WHERE "rank" IS NULL;--> statement-breakpoint
ALTER TABLE "project_fields" ALTER COLUMN "rank" SET DEFAULT 'a0';--> statement-breakpoint
ALTER TABLE "project_fields" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "rank" SET DEFAULT 'a0';--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "statuses" ALTER COLUMN "rank" SET DEFAULT 'a0';--> statement-breakpoint
ALTER TABLE "statuses" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_types" ALTER COLUMN "rank" SET DEFAULT 'a0';--> statement-breakpoint
ALTER TABLE "ticket_types" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "api_tokens" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "feed_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_page_comment_id_page_comments_id_fk" FOREIGN KEY ("page_comment_id") REFERENCES "public"."page_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_runs_created_idx" ON "automation_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "automation_runs_ticket_idx" ON "automation_runs" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_created_idx" ON "webhook_deliveries" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "meeting_action_items_ticket_idx" ON "meeting_action_items" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "meetings_agenda_page_idx" ON "meetings" USING btree ("agenda_page_id");--> statement-breakpoint
CREATE INDEX "notifications_comment_idx" ON "notifications" USING btree ("comment_id");--> statement-breakpoint
CREATE INDEX "notifications_created_idx" ON "notifications" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "notifications_page_comment_idx" ON "notifications" USING btree ("page_comment_id");--> statement-breakpoint
CREATE INDEX "notifications_page_idx" ON "notifications" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "notifications_ticket_idx" ON "notifications" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "notifications_workspace_idx" ON "notifications" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "saved_filters_project_idx" ON "saved_filters" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "page_comments_parent_comment_idx" ON "page_comments" USING btree ("parent_comment_id");--> statement-breakpoint
CREATE INDEX "pages_parent_idx" ON "pages" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "status_transitions_from_status_idx" ON "status_transitions" USING btree ("from_status_id");--> statement-breakpoint
CREATE INDEX "status_transitions_to_status_idx" ON "status_transitions" USING btree ("to_status_id");--> statement-breakpoint
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_id_page_uq" UNIQUE("id","page_id");--> statement-breakpoint
ALTER TABLE "import_runs" ADD CONSTRAINT "import_runs_status_check" CHECK ("import_runs"."status" in ('running', 'ready', 'completed', 'failed', 'cancelled'));--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_kind_check" CHECK ("meetings"."kind" in ('standup', 'planning', 'retro', 'review', 'other'));--> statement-breakpoint
-- Finding 11b: a page's current version must belong to that page.
ALTER TABLE "pages" DROP CONSTRAINT "pages_current_version_id_page_versions_id_fk";--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_current_version_id_page_versions_id_fk"
  FOREIGN KEY ("current_version_id", "id") REFERENCES "page_versions" ("id", "page_id")
  ON DELETE SET NULL ("current_version_id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
-- Findings 11a / N9: guard page hierarchy against cycles and excessive depth
-- for every writer (including direct SQL), under a per-space advisory lock.
CREATE OR REPLACE FUNCTION public.pages_validate_parent() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
DECLARE
  parent_space uuid;
  v_cursor uuid;
  v_depth integer := 0;
  v_height integer := 0;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('page-hierarchy:' || NEW.space_id::text));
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
  v_cursor := NEW.parent_id;
  WHILE v_cursor IS NOT NULL LOOP
    IF v_cursor = NEW.id THEN
      RAISE EXCEPTION 'page parent cycle detected';
    END IF;
    v_depth := v_depth + 1;
    EXIT WHEN v_depth > 20;
    SELECT parent_id INTO v_cursor FROM pages WHERE id = v_cursor;
  END LOOP;
  IF TG_OP = 'UPDATE' THEN
    WITH RECURSIVE below(id, depth) AS (
      SELECT NEW.id, 0
      UNION
      SELECT c.id, b.depth + 1 FROM pages c JOIN below b ON c.parent_id = b.id WHERE b.depth <= 20
    )
    SELECT max(depth) INTO v_height FROM below;
  END IF;
  IF v_depth + coalesce(v_height, 0) > 20 THEN
    RAISE EXCEPTION 'the page tree is too deep';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
-- Finding 11c: direct SQL changes to a status category keep tickets.resolved_at in sync.
CREATE OR REPLACE FUNCTION public.statuses_sync_resolved_at() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
BEGIN
  IF NEW.category IS DISTINCT FROM OLD.category THEN
    UPDATE tickets SET resolved_at = CASE WHEN NEW.category = 'done'
      THEN coalesce(resolved_at, now()) ELSE NULL END
    WHERE status_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER statuses_sync_resolved_at
  AFTER UPDATE OF category ON statuses
  FOR EACH ROW EXECUTE FUNCTION public.statuses_sync_resolved_at();--> statement-breakpoint
-- N10: changing a ticket type's parent rule also validates live children of
-- tickets of that type (companion to tickets_validate_parent).
CREATE OR REPLACE FUNCTION public.ticket_types_validate_children() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
DECLARE
  v_rule "public"."parent_rule";
BEGIN
  IF NEW.parent_rule IS DISTINCT FROM OLD.parent_rule THEN
    PERFORM pg_advisory_xact_lock(hashtext('workspace-ticket-types:' || NEW.workspace_id::text));
    v_rule := NEW.parent_rule;
    IF EXISTS (
      SELECT 1 FROM tickets c JOIN ticket_types ct ON ct.id = c.type_id
      JOIN tickets p ON p.id = c.parent_id AND p.type_id = NEW.id
      WHERE c.deleted_at IS NULL AND p.deleted_at IS NULL
        AND ((ct.parent_rule = 'subtask' AND v_rule <> 'epic_child')
          OR (ct.parent_rule = 'epic_child' AND v_rule <> 'none'))
    ) THEN
      RAISE EXCEPTION 'children of tickets of this type are not allowed under the new rule';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER ticket_types_validate_children
  BEFORE UPDATE OF parent_rule ON ticket_types
  FOR EACH ROW EXECUTE FUNCTION public.ticket_types_validate_children();--> statement-breakpoint
-- N8: pin search_path on the remaining trigger functions (0037 and 0043).
CREATE OR REPLACE FUNCTION public.forbid_admin_membership() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
DECLARE role_of_user text;
BEGIN
  SELECT system_role::text INTO role_of_user FROM users WHERE id = NEW.user_id FOR SHARE;
  IF role_of_user = 'admin' THEN
    RAISE EXCEPTION 'system admins hold no workspace memberships (user_id=%)', NEW.user_id
      USING ERRCODE = 'check_violation',
            HINT = 'Delete the membership, or demote the account, first.';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.forbid_member_promotion() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
BEGIN
  IF NEW.system_role = 'admin'
     AND OLD.system_role IS DISTINCT FROM 'admin'
     AND EXISTS (SELECT 1 FROM memberships WHERE user_id = NEW.id) THEN
    RAISE EXCEPTION 'user % still holds workspace memberships', NEW.id
      USING ERRCODE = 'check_violation',
            HINT = 'Delete the memberships before promoting the account.';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.tickets_validate_parent() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $$
DECLARE
  v_new_rule "public"."parent_rule";
  v_parent_rule "public"."parent_rule";
  v_parent_project uuid;
  v_type_changed boolean := TG_OP = 'UPDATE' AND NEW.type_id IS DISTINCT FROM OLD.type_id;
  v_parent_changed boolean := TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id;
  v_cursor uuid;
  v_depth integer := 0;
  v_height integer := 0;
BEGIN
  IF v_type_changed OR (v_parent_changed AND NEW.parent_id IS NOT NULL) THEN
    PERFORM pg_advisory_xact_lock(hashtext('ticket-hierarchy:' || NEW.project_id::text));
  END IF;
  SELECT it.parent_rule INTO v_new_rule FROM "public"."ticket_types" it WHERE it.id = NEW.type_id;
  IF v_type_changed AND EXISTS (
    SELECT 1 FROM tickets c JOIN ticket_types ct ON ct.id = c.type_id
    WHERE c.parent_id = NEW.id AND c.deleted_at IS NULL
      AND ((ct.parent_rule = 'subtask' AND v_new_rule <> 'epic_child')
        OR (ct.parent_rule = 'epic_child' AND v_new_rule <> 'none'))
  ) THEN
    RAISE EXCEPTION 'children of this ticket are not allowed under the new type';
  END IF;
  IF v_new_rule = 'none' AND NEW.parent_id IS NOT NULL THEN
    RAISE EXCEPTION 'this ticket type cannot have a parent';
  END IF;
  IF NEW.parent_id IS NULL THEN
    IF v_new_rule = 'subtask' THEN
      RAISE EXCEPTION 'this ticket type needs a parent';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'an ticket cannot be its own parent';
  END IF;
  SELECT it.parent_rule, p.project_id INTO v_parent_rule, v_parent_project
  FROM "public"."tickets" p JOIN "public"."ticket_types" it ON it.id = p.type_id
  WHERE p.id = NEW.parent_id AND p.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent ticket % does not exist', NEW.parent_id;
  END IF;
  IF v_parent_project IS DISTINCT FROM NEW.project_id THEN
    RAISE EXCEPTION 'parent ticket must be in the same project';
  END IF;
  IF v_new_rule = 'subtask' AND v_parent_rule <> 'epic_child' THEN
    RAISE EXCEPTION 'a subtask parent must allow children';
  ELSIF v_new_rule = 'epic_child' AND v_parent_rule <> 'none' THEN
    RAISE EXCEPTION 'this ticket type needs a parent type with no parent';
  END IF;
  IF v_parent_changed THEN
    v_cursor := NEW.parent_id;
    WHILE v_cursor IS NOT NULL LOOP
      IF v_cursor = NEW.id THEN
        RAISE EXCEPTION 'parent cycle detected';
      END IF;
      v_depth := v_depth + 1;
      EXIT WHEN v_depth > 20;
      SELECT parent_id INTO v_cursor FROM tickets WHERE id = v_cursor;
    END LOOP;
    IF TG_OP = 'UPDATE' THEN
      WITH RECURSIVE below(id, depth) AS (
        SELECT NEW.id, 0
        UNION
        SELECT c.id, b.depth + 1 FROM tickets c JOIN below b ON c.parent_id = b.id WHERE b.depth <= 20
      )
      SELECT max(depth) INTO v_height FROM below;
    END IF;
    IF v_depth + v_height > 20 THEN
      RAISE EXCEPTION 'the parent chain is too deep';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
