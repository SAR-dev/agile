-- System admins hold no workspace memberships (docs/decisions.md, "System
-- admins never hold memberships"): the system role governs only the
-- installation-wide admin plane, and tenant rights come from memberships
-- alone. Two triggers keep that true for every writer:
--
--   memberships_no_system_admin  rejects a membership row for a system admin
--   users_no_member_promotion    rejects promoting a user who still holds one
--
-- They are the database half of the guard. The application refuses the same
-- writes up front with readable errors (lib/workspaces/invites.ts,
-- lib/auth/invites.ts, lib/admin/service.ts, lib/import/jira-writer,
-- cli.js), and lib/permissions/ctx.ts ignores any leftover row for an admin.
-- Triggers do not check rows that already exist. Find and remove them with
-- `node cli.js admin-memberships` (docs/runbook.md).

CREATE OR REPLACE FUNCTION forbid_admin_membership() RETURNS trigger AS $$
DECLARE role_of_user text;
BEGIN
  -- FOR SHARE makes this wait for a promotion running at the same time.
  SELECT system_role::text INTO role_of_user FROM users WHERE id = NEW.user_id FOR SHARE;
  IF role_of_user = 'admin' THEN
    RAISE EXCEPTION 'system admins hold no workspace memberships (user_id=%)', NEW.user_id
      USING ERRCODE = 'check_violation',
            HINT = 'Delete the membership, or demote the account, first.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER memberships_no_system_admin
  BEFORE INSERT OR UPDATE OF user_id ON memberships
  FOR EACH ROW EXECUTE FUNCTION forbid_admin_membership();

CREATE OR REPLACE FUNCTION forbid_member_promotion() RETURNS trigger AS $$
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
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_no_member_promotion
  BEFORE UPDATE OF system_role ON users
  FOR EACH ROW EXECUTE FUNCTION forbid_member_promotion();
