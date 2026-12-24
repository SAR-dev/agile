-- Squashed custom objects: everything Drizzle cannot express, extracted
-- verbatim from the pre-squash schema (originally migrations 0000-0003,
-- 0010-0013, 0015, 0017, 0024-0028, 0032 and later trigger/constraint fixes).

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.tickets_validate_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_new_rule "public"."parent_rule";
  v_parent_rule "public"."parent_rule";
  v_parent_project uuid;
BEGIN
  SELECT it.parent_rule INTO v_new_rule FROM "public"."ticket_types" it WHERE it.id = NEW.type_id;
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
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.tickets_set_resolved_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  new_category text;
  old_category text;
BEGIN
  SELECT category INTO new_category FROM "public"."statuses" WHERE id = NEW.status_id;
  IF TG_OP = 'INSERT' THEN
    NEW.resolved_at := CASE WHEN new_category = 'done' THEN now() ELSE NULL END;
  ELSE
    SELECT category INTO old_category FROM "public"."statuses" WHERE id = OLD.status_id;
    IF new_category = 'done' AND coalesce(old_category, '') <> 'done' THEN
      NEW.resolved_at := now();
    ELSIF coalesce(new_category, '') <> 'done' THEN
      NEW.resolved_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.comments_validate_reply() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  parent_record record;
BEGIN
  IF NEW.parent_comment_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'comments' THEN
    SELECT "parent_comment_id", "ticket_id" INTO parent_record FROM "public"."comments" WHERE "id" = NEW.parent_comment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'parent comment does not exist';
    END IF;
    IF parent_record.parent_comment_id IS NOT NULL THEN
      RAISE EXCEPTION 'replies are only one level deep';
    END IF;
    IF parent_record.ticket_id IS DISTINCT FROM NEW.ticket_id THEN
      RAISE EXCEPTION 'reply must belong to the same ticket';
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
$$;

CREATE FUNCTION public.pages_validate_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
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
$$;

ALTER TABLE public.tickets ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (((setweight(to_tsvector('simple'::regconfig, (COALESCE(title, ''::character varying))::text), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, COALESCE(description_text, ''::text)), 'B'::"char")))) STORED;

ALTER TABLE public.pages ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (((setweight(to_tsvector('simple'::regconfig, COALESCE(title, ''::text)), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, COALESCE(content_text, ''::text)), 'B'::"char")))) STORED;

ALTER TABLE ONLY public.attachments ADD CONSTRAINT attachments_single_parent_check CHECK ((num_nonnulls(ticket_id, comment_id, page_id) = 1));
ALTER TABLE ONLY public.attachments ADD CONSTRAINT attachments_size_cap_check CHECK ((size_bytes <= 26214400));
ALTER TABLE ONLY public.invites ADD CONSTRAINT invites_locale_check CHECK (((locale IS NULL) OR (locale = ANY (ARRAY['en'::text, 'ja'::text]))));
ALTER TABLE ONLY public.ticket_links ADD CONSTRAINT ticket_links_no_self_check CHECK ((source_ticket_id <> target_ticket_id));
ALTER TABLE ONLY public.ticket_links ADD CONSTRAINT ticket_links_relates_canonical_check CHECK (((type <> 'relates'::public.link_type) OR (source_ticket_id < target_ticket_id)));
ALTER TABLE ONLY public.tickets ADD CONSTRAINT tickets_no_self_parent_check CHECK ((parent_id <> id));
ALTER TABLE ONLY public.projects ADD CONSTRAINT projects_key_format_check CHECK (((key)::text ~ '^[A-Z][A-Z0-9]{1,9}$'::text));
ALTER TABLE ONLY public.spaces ADD CONSTRAINT spaces_default_access_check CHECK ((default_access <> 'admin'::public.space_access));
ALTER TABLE ONLY public.sprints ADD CONSTRAINT sprints_dates_check CHECK (((end_date IS NULL) OR (start_date IS NULL) OR (end_date >= start_date)));
ALTER TABLE ONLY public.user_settings ADD CONSTRAINT user_settings_locale_check CHECK (((locale IS NULL) OR (locale = ANY (ARRAY['en'::text, 'ja'::text]))));
ALTER TABLE ONLY public.worklogs ADD CONSTRAINT worklogs_minutes_positive CHECK (((minutes > 0) AND (minutes <= 60000)));
ALTER TABLE ONLY public.workspace_ai_settings ADD CONSTRAINT workspace_ai_settings_api_key_len CHECK (((api_key_enc IS NULL) OR (length(api_key_enc) <= 8192)));
ALTER TABLE ONLY public.workspace_ai_settings ADD CONSTRAINT workspace_ai_settings_base_url_len CHECK ((length(base_url) <= 2048));
ALTER TABLE ONLY public.workspace_ai_settings ADD CONSTRAINT workspace_ai_settings_model_len CHECK (((length(model) >= 1) AND (length(model) <= 200)));

CREATE UNIQUE INDEX ticket_links_symmetric_pair_uq ON public.ticket_links USING btree (type, LEAST(source_ticket_id, target_ticket_id), GREATEST(source_ticket_id, target_ticket_id)) WHERE (type = ANY (ARRAY['blocks'::public.link_type, 'duplicates'::public.link_type]));
CREATE INDEX tickets_description_trgm_idx ON public.tickets USING gin (description_text public.gin_trgm_ops);
CREATE INDEX tickets_search_idx ON public.tickets USING gin (search_vector);
CREATE INDEX tickets_title_trgm_idx ON public.tickets USING gin (title public.gin_trgm_ops);
CREATE INDEX pages_content_trgm_idx ON public.pages USING gin (content_text public.gin_trgm_ops);
CREATE INDEX pages_search_idx ON public.pages USING gin (search_vector);
CREATE INDEX pages_title_trgm_idx ON public.pages USING gin (title public.gin_trgm_ops);

ALTER TABLE ONLY public.pages DROP CONSTRAINT IF EXISTS pages_current_version_id_page_versions_id_fk;
ALTER TABLE ONLY public.pages ADD CONSTRAINT pages_current_version_id_page_versions_id_fk FOREIGN KEY (current_version_id) REFERENCES public.page_versions(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;

CREATE TRIGGER automation_rules_set_updated_at BEFORE UPDATE ON public.automation_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER comments_validate_reply BEFORE INSERT OR UPDATE OF parent_comment_id, ticket_id ON public.comments FOR EACH ROW EXECUTE FUNCTION public.comments_validate_reply();
CREATE TRIGGER instance_settings_set_updated_at BEFORE UPDATE ON public.instance_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER integration_endpoints_set_updated_at BEFORE UPDATE ON public.integration_endpoints FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER ticket_checklist_items_set_updated_at BEFORE UPDATE ON public.ticket_checklist_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER ticket_dev_links_set_updated_at BEFORE UPDATE ON public.ticket_dev_links FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER ticket_field_values_set_updated_at BEFORE UPDATE ON public.ticket_field_values FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER ticket_templates_set_updated_at BEFORE UPDATE ON public.ticket_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER ticket_types_set_updated_at BEFORE UPDATE ON public.ticket_types FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tickets_resolved_at BEFORE INSERT OR UPDATE OF status_id ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.tickets_set_resolved_at();
CREATE TRIGGER tickets_set_updated_at BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tickets_validate_parent BEFORE INSERT OR UPDATE OF parent_id, type_id, project_id ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.tickets_validate_parent();
CREATE TRIGGER page_comments_validate_reply BEFORE INSERT OR UPDATE OF parent_comment_id, page_id ON public.page_comments FOR EACH ROW EXECUTE FUNCTION public.comments_validate_reply();
CREATE TRIGGER page_drafts_set_updated_at BEFORE UPDATE ON public.page_drafts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER page_permissions_set_updated_at BEFORE UPDATE ON public.page_permissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pages_set_updated_at BEFORE UPDATE ON public.pages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pages_validate_parent BEFORE INSERT OR UPDATE OF parent_id, space_id ON public.pages FOR EACH ROW EXECUTE FUNCTION public.pages_validate_parent();
CREATE TRIGGER project_access_requests_set_updated_at BEFORE UPDATE ON public.project_access_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER project_components_set_updated_at BEFORE UPDATE ON public.project_components FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER project_fields_set_updated_at BEFORE UPDATE ON public.project_fields FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER project_releases_set_updated_at BEFORE UPDATE ON public.project_releases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER project_templates_set_updated_at BEFORE UPDATE ON public.project_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER saved_filters_set_updated_at BEFORE UPDATE ON public.saved_filters FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER spaces_set_updated_at BEFORE UPDATE ON public.spaces FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER sprints_set_updated_at BEFORE UPDATE ON public.sprints FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER status_transitions_set_updated_at BEFORE UPDATE ON public.status_transitions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER statuses_set_updated_at BEFORE UPDATE ON public.statuses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER webhook_deliveries_set_updated_at BEFORE UPDATE ON public.webhook_deliveries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER webhook_subscriptions_set_updated_at BEFORE UPDATE ON public.webhook_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER worklogs_set_updated_at BEFORE UPDATE ON public.worklogs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER workspace_ai_settings_set_updated_at BEFORE UPDATE ON public.workspace_ai_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER workspaces_set_updated_at BEFORE UPDATE ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
