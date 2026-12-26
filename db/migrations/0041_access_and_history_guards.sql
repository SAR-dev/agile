-- Leaving a workspace removes everything that granted the person access to it,
-- for every writer (service, CLI, user cascade). No constraint links grant
-- rows to `memberships`, so this trigger is that link. The application records
-- the audit trail before deleting (lib/workspaces/departure.ts).
CREATE OR REPLACE FUNCTION revoke_workspace_access() RETURNS trigger AS $$
BEGIN
  -- The workspace itself is being deleted: its rows cascade on their own.
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = OLD.workspace_id) THEN
    RETURN NULL;
  END IF;

  DELETE FROM project_members g USING projects p
    WHERE g.project_id = p.id AND p.workspace_id = OLD.workspace_id AND g.user_id = OLD.user_id;
  DELETE FROM project_access_requests
    WHERE workspace_id = OLD.workspace_id AND user_id = OLD.user_id AND status = 'pending';
  UPDATE projects SET lead_id = NULL
    WHERE workspace_id = OLD.workspace_id AND lead_id = OLD.user_id;
  UPDATE projects SET triage_assignee_ids = array_remove(triage_assignee_ids, OLD.user_id)
    WHERE workspace_id = OLD.workspace_id AND OLD.user_id = ANY (triage_assignee_ids);

  DELETE FROM space_members g USING spaces s
    WHERE g.space_id = s.id AND s.workspace_id = OLD.workspace_id AND g.user_id = OLD.user_id;
  DELETE FROM page_permissions g USING pages pg, spaces s
    WHERE g.page_id = pg.id AND pg.space_id = s.id AND s.workspace_id = OLD.workspace_id AND g.user_id = OLD.user_id;

  DELETE FROM ticket_watchers w USING tickets t, projects p
    WHERE w.ticket_id = t.id AND t.project_id = p.id AND p.workspace_id = OLD.workspace_id AND w.user_id = OLD.user_id;
  DELETE FROM page_watchers w USING pages pg, spaces s
    WHERE w.page_id = pg.id AND pg.space_id = s.id AND s.workspace_id = OLD.workspace_id AND w.user_id = OLD.user_id;
  DELETE FROM space_watchers w USING spaces s
    WHERE w.space_id = s.id AND s.workspace_id = OLD.workspace_id AND w.user_id = OLD.user_id;

  UPDATE api_tokens SET revoked_at = now()
    WHERE workspace_id = OLD.workspace_id AND created_by = OLD.user_id AND revoked_at IS NULL;

  UPDATE tickets t SET assignee_id = NULL, updated_at = now()
    FROM projects p, statuses st
    WHERE t.project_id = p.id AND st.id = t.status_id AND p.workspace_id = OLD.workspace_id
      AND t.assignee_id = OLD.user_id AND st.category <> 'done';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER memberships_revoke_access
  AFTER DELETE ON memberships
  FOR EACH ROW EXECUTE FUNCTION revoke_workspace_access();
--> statement-breakpoint
-- A soft-deleted ticket must never hold an open sprint history row.
CREATE OR REPLACE FUNCTION forbid_open_history_for_deleted_ticket() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM tickets WHERE id = NEW.ticket_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'deleted ticket % cannot have open sprint history', NEW.ticket_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER sprint_ticket_history_live_ticket
  BEFORE INSERT OR UPDATE OF ticket_id, removed_at ON sprint_ticket_history
  FOR EACH ROW WHEN (NEW.removed_at IS NULL)
  EXECUTE FUNCTION forbid_open_history_for_deleted_ticket();
