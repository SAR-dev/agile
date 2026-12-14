-- Undo the restricting side effect of 0036_project_lead_backfill.
--
-- 0036 inserted a project_members 'lead' row for every project with a
-- lead_id, intending lead_id to stay a display pointer on open projects.
-- Phase 11 semantics ("any project_members row = restricted project",
-- see lib/permissions/can.ts) turned those rows into restrictions that
-- locked every non-owner member out of such projects. The service layer
-- avoids this for later changes (upsertLeadRole returns early when no
-- rows exist), so the fix only has to remove the rows 0036 created.
--
-- Rows 0036 inserted share one transaction timestamp (a single bulk
-- INSERT ... SELECT) and are the project's ONLY member row. Intentional
-- sole-lead restrictions created later have distinct created_at values
-- and are preserved, unless the lead is the workspace owner (an implicit
-- lead who never needs a row). A project restricted by a single 0036 row
-- with a non-owner lead is indistinguishable from an intentional one and
-- is left restricted (fail-safe); a lead can clear it in Project
-- settings -> Project members.
DELETE FROM "project_members" AS pm
USING "projects" AS p
WHERE pm."project_id" = p."id"
  AND pm."role" = 'lead'
  AND pm."user_id" = p."lead_id"
  AND NOT EXISTS (
    SELECT 1 FROM "project_members" AS other
    WHERE other."project_id" = p."id" AND other."user_id" <> pm."user_id"
  )
  AND (
    EXISTS (
      SELECT 1 FROM "project_members" AS batch
      WHERE batch."created_at" = pm."created_at" AND batch."project_id" <> pm."project_id"
    )
    OR EXISTS (
      SELECT 1 FROM "memberships" AS m
      WHERE m."workspace_id" = p."workspace_id" AND m."user_id" = pm."user_id" AND m."role" = 'owner'
    )
  );
