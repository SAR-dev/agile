-- Backfill (E1): every project's primary lead (projects.lead_id) gains the
-- lead role in project_members, so the member role can stay authoritative
-- for permissions while lead_id remains the displayed primary lead.
-- Additive only: existing rows are kept, no columns are dropped, and extra
-- lead roles beyond the primary lead are left for a lead to review.
INSERT INTO "project_members" ("project_id", "user_id", "role")
SELECT "id", "lead_id", 'lead'
FROM "projects"
WHERE "lead_id" IS NOT NULL
ON CONFLICT ("project_id", "user_id") DO NOTHING;
