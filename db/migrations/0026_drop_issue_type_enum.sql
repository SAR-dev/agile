ALTER TABLE "issues" ALTER COLUMN "type_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" DROP CONSTRAINT "issues_epic_no_parent_check";--> statement-breakpoint
ALTER TABLE "issues" DROP CONSTRAINT "issues_subtask_has_parent_check";--> statement-breakpoint
DROP TRIGGER "issues_validate_parent" ON "issues";--> statement-breakpoint
-- Parent rules now come from the type rows, not the dropped enum column.
CREATE OR REPLACE FUNCTION "public"."issues_validate_parent"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_new_rule "public"."parent_rule";
  v_parent_rule "public"."parent_rule";
  v_parent_project uuid;
BEGIN
  SELECT it.parent_rule INTO v_new_rule FROM "public"."issue_types" it WHERE it.id = NEW.type_id;
  IF v_new_rule = 'none' AND NEW.parent_id IS NOT NULL THEN
    RAISE EXCEPTION 'this issue type cannot have a parent';
  END IF;
  IF NEW.parent_id IS NULL THEN
    IF v_new_rule = 'subtask' THEN
      RAISE EXCEPTION 'this issue type needs a parent';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'an issue cannot be its own parent';
  END IF;
  SELECT it.parent_rule, p.project_id INTO v_parent_rule, v_parent_project
  FROM "public"."issues" p JOIN "public"."issue_types" it ON it.id = p.type_id
  WHERE p.id = NEW.parent_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent issue % does not exist', NEW.parent_id;
  END IF;
  IF v_parent_project IS DISTINCT FROM NEW.project_id THEN
    RAISE EXCEPTION 'parent issue must be in the same project';
  END IF;
  IF v_new_rule = 'subtask' AND v_parent_rule <> 'epic_child' THEN
    RAISE EXCEPTION 'a subtask parent must allow children';
  ELSIF v_new_rule = 'epic_child' AND v_parent_rule <> 'none' THEN
    RAISE EXCEPTION 'this issue type needs a parent type with no parent';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "issues_validate_parent" BEFORE INSERT OR UPDATE OF "parent_id", "type_id", "project_id" ON "issues" FOR EACH ROW EXECUTE FUNCTION "public"."issues_validate_parent"();--> statement-breakpoint
ALTER TABLE "issues" DROP COLUMN "type";--> statement-breakpoint
DROP TYPE "public"."issue_type";