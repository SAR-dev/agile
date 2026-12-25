CREATE INDEX "tickets_project_rank_idx" ON "tickets" USING btree ("project_id","rank" DESC NULLS FIRST,"id" DESC NULLS FIRST);
--> statement-breakpoint
-- Sprint, release, component and space links must stay inside their project / workspace.
ALTER TABLE sprints ADD CONSTRAINT sprints_id_project_uq UNIQUE (id, project_id);
--> statement-breakpoint
ALTER TABLE project_releases ADD CONSTRAINT project_releases_id_project_uq UNIQUE (id, project_id);
--> statement-breakpoint
ALTER TABLE project_components ADD CONSTRAINT project_components_id_project_uq UNIQUE (id, project_id);
--> statement-breakpoint
ALTER TABLE projects ADD CONSTRAINT projects_id_workspace_uq UNIQUE (id, workspace_id);
--> statement-breakpoint
ALTER TABLE tickets ADD CONSTRAINT tickets_sprint_same_project
  FOREIGN KEY (sprint_id, project_id) REFERENCES sprints (id, project_id) ON DELETE SET NULL (sprint_id);
--> statement-breakpoint
ALTER TABLE tickets ADD CONSTRAINT tickets_release_same_project
  FOREIGN KEY (release_id, project_id) REFERENCES project_releases (id, project_id) ON DELETE SET NULL (release_id);
--> statement-breakpoint
ALTER TABLE tickets ADD CONSTRAINT tickets_component_same_project
  FOREIGN KEY (component_id, project_id) REFERENCES project_components (id, project_id) ON DELETE SET NULL (component_id);
--> statement-breakpoint
ALTER TABLE spaces ADD CONSTRAINT spaces_project_same_workspace
  FOREIGN KEY (project_id, workspace_id) REFERENCES projects (id, workspace_id) ON DELETE SET NULL (project_id);
--> statement-breakpoint
-- Status and type belong to a workspace, which tickets only know through their project.
CREATE FUNCTION tickets_validate_workspace() RETURNS trigger AS $$
DECLARE
  v_workspace uuid;
BEGIN
  SELECT workspace_id INTO v_workspace FROM projects WHERE id = NEW.project_id;
  IF EXISTS (SELECT 1 FROM statuses WHERE id = NEW.status_id AND workspace_id <> v_workspace)
     OR EXISTS (SELECT 1 FROM ticket_types WHERE id = NEW.type_id AND workspace_id <> v_workspace) THEN
    RAISE EXCEPTION 'ticket status and type must belong to the project''s workspace'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER tickets_validate_workspace
  BEFORE INSERT OR UPDATE OF status_id, type_id, project_id ON tickets
  FOR EACH ROW EXECUTE FUNCTION tickets_validate_workspace();
--> statement-breakpoint
CREATE FUNCTION ticket_labels_validate_project() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM tickets t JOIN labels l ON l.id = NEW.label_id
    WHERE t.id = NEW.ticket_id AND t.project_id <> l.project_id
  ) THEN
    RAISE EXCEPTION 'label must belong to the ticket''s project' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER ticket_labels_validate_project
  BEFORE INSERT OR UPDATE ON ticket_labels
  FOR EACH ROW EXECUTE FUNCTION ticket_labels_validate_project();
--> statement-breakpoint
-- A cross-project move replaces the labels after moving the row, so check at commit.
CREATE FUNCTION tickets_validate_moved_labels() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM ticket_labels tl JOIN labels l ON l.id = tl.label_id JOIN tickets t ON t.id = tl.ticket_id
    WHERE tl.ticket_id = NEW.id AND t.project_id <> l.project_id
  ) THEN
    RAISE EXCEPTION 'label must belong to the ticket''s project' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tickets_validate_moved_labels
  AFTER UPDATE OF project_id ON tickets DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION tickets_validate_moved_labels();
--> statement-breakpoint
-- Adds to 0002: a per-project lock, cycle and depth checks, and the downward check on type change.
CREATE OR REPLACE FUNCTION public.tickets_validate_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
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
  -- Before any read, so that each check sees what the previous lock holder committed.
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
  WHERE p.id = NEW.parent_id;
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
