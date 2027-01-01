-- Workflows: database-side upkeep and the data migration from status_transitions.
-- status_transitions is only read here; it stays for one release as a fallback.

-- The workspace's default workflow, created on first use.
CREATE FUNCTION public.ensure_default_workflow(target uuid) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE
  found uuid;
BEGIN
  INSERT INTO workflows (workspace_id, name, is_default) VALUES (target, 'Default', true)
    ON CONFLICT (workspace_id) WHERE is_default DO NOTHING;
  SELECT id INTO found FROM workflows WHERE workspace_id = target AND is_default;
  RETURN found;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.workspaces_default_workflow() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM public.ensure_default_workflow(NEW.id);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workspaces_default_workflow AFTER INSERT ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.workspaces_default_workflow();
--> statement-breakpoint
-- A new status joins the default workflow and can be entered from any status.
CREATE FUNCTION public.statuses_default_workflow() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  flow uuid := public.ensure_default_workflow(NEW.workspace_id);
BEGIN
  INSERT INTO workflow_statuses (workflow_id, status_id, rank) VALUES (flow, NEW.id, NEW.rank) ON CONFLICT DO NOTHING;
  INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id) VALUES (flow, NULL, NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER statuses_default_workflow AFTER INSERT ON public.statuses FOR EACH ROW EXECUTE FUNCTION public.statuses_default_workflow();
--> statement-breakpoint
-- A new project gets the workflows that mirror the ticket types' old rules.
CREATE FUNCTION public.projects_legacy_workflows() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO workflow_assignments (project_id, type_id, workflow_id)
    SELECT NEW.id, w.legacy_type_id, w.id FROM workflows w
    WHERE w.workspace_id = NEW.workspace_id AND w.legacy_type_id IS NOT NULL
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER projects_legacy_workflows AFTER INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.projects_legacy_workflows();
--> statement-breakpoint
CREATE TRIGGER workflows_set_updated_at BEFORE UPDATE ON public.workflows FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER workflow_transitions_set_updated_at BEFORE UPDATE ON public.workflow_transitions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
--> statement-breakpoint
-- Existing workspaces: default workflow with every status (archived ones too, so a restore needs nothing).
SELECT public.ensure_default_workflow(id) FROM workspaces;
--> statement-breakpoint
INSERT INTO workflow_statuses (workflow_id, status_id, rank)
  SELECT w.id, s.id, s.rank FROM statuses s JOIN workflows w ON w.workspace_id = s.workspace_id AND w.is_default;
--> statement-breakpoint
INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id)
  SELECT w.id, NULL, s.id FROM statuses s JOIN workflows w ON w.workspace_id = s.workspace_id AND w.is_default;
--> statement-breakpoint
-- One workflow per ticket type that has rules.
INSERT INTO workflows (workspace_id, name, legacy_type_id)
  SELECT t.workspace_id, t.name, t.id FROM ticket_types t
  WHERE EXISTS (SELECT 1 FROM status_transitions st WHERE st.type_id = t.id);
--> statement-breakpoint
INSERT INTO workflow_statuses (workflow_id, status_id, rank)
  SELECT w.id, s.id, s.rank FROM workflows w
  JOIN statuses s ON EXISTS (
    SELECT 1 FROM status_transitions st
    WHERE st.type_id = w.legacy_type_id AND s.id IN (st.from_status_id, st.to_status_id)
  );
--> statement-breakpoint
INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id, conditions)
  SELECT w.id, st.from_status_id, st.to_status_id,
    CASE WHEN jsonb_array_length(st.required_fields) > 0
      THEN jsonb_build_object('must', jsonb_build_object('requiredFields', st.required_fields))
      ELSE '{}'::jsonb
    END
  FROM status_transitions st
  JOIN workflows w ON w.legacy_type_id = st.type_id
  WHERE st.from_status_id <> st.to_status_id;
--> statement-breakpoint
INSERT INTO workflow_assignments (project_id, type_id, workflow_id)
  SELECT p.id, w.legacy_type_id, w.id FROM workflows w
  JOIN projects p ON p.workspace_id = w.workspace_id
  WHERE w.legacy_type_id IS NOT NULL;
