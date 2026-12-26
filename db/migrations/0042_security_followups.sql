ALTER TABLE "invites" ADD COLUMN "setup" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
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

  -- Inbound integrations act as their creator; a re-invite must not revive them.
  UPDATE integration_endpoints SET enabled = false, updated_at = now()
    WHERE workspace_id = OLD.workspace_id AND created_by = OLD.user_id AND enabled;

  UPDATE api_tokens SET revoked_at = now()
    WHERE workspace_id = OLD.workspace_id AND created_by = OLD.user_id AND revoked_at IS NULL;

  UPDATE tickets t SET assignee_id = NULL, updated_at = now()
    FROM projects p, statuses st
    WHERE t.project_id = p.id AND st.id = t.status_id AND p.workspace_id = OLD.workspace_id
      AND t.assignee_id = OLD.user_id AND st.category <> 'done';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
