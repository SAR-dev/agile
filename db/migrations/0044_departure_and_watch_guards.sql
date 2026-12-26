-- S3 residual: outbound webhook subscriptions and automation rules created by
-- a departed member must not keep acting on the workspace. Webhooks hold an
-- HMAC secret the former member knows; automation rules carry a creator and
-- actor reference that a re-invite must not revive.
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

  DELETE FROM webhook_subscriptions
    WHERE workspace_id = OLD.workspace_id AND created_by = OLD.user_id;
  UPDATE automation_rules SET enabled = false, disabled_reason = 'actor_left', updated_at = now()
    WHERE workspace_id = OLD.workspace_id AND enabled
      AND (created_by = OLD.user_id OR actor_id = OLD.user_id);

  UPDATE tickets t SET assignee_id = NULL, updated_at = now()
    FROM projects p, statuses st
    WHERE t.project_id = p.id AND st.id = t.status_id AND p.workspace_id = OLD.workspace_id
      AND t.assignee_id = OLD.user_id AND st.category <> 'done';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
-- N7: revoking a project or page ACL grant must also drop that person's
-- watchers, so no SSE pings or hidden notification rows survive the removal.
CREATE OR REPLACE FUNCTION revoke_project_watch() RETURNS trigger AS $$
BEGIN
  DELETE FROM ticket_watchers w USING tickets t
    WHERE w.ticket_id = t.id AND t.project_id = OLD.project_id AND w.user_id = OLD.user_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER project_members_revoke_watch
  AFTER DELETE OR UPDATE OF user_id, project_id ON project_members
  FOR EACH ROW EXECUTE FUNCTION revoke_project_watch();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION revoke_page_watch() RETURNS trigger AS $$
BEGIN
  DELETE FROM page_watchers WHERE page_id = OLD.page_id AND user_id = OLD.user_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public';
--> statement-breakpoint
CREATE TRIGGER page_permissions_revoke_watch
  AFTER DELETE OR UPDATE OF user_id, page_id ON page_permissions
  FOR EACH ROW EXECUTE FUNCTION revoke_page_watch();
