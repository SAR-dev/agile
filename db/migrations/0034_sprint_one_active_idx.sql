CREATE UNIQUE INDEX IF NOT EXISTS "sprints_one_active_per_project_idx" ON "sprints" ("project_id") WHERE "sprints"."state" = 'active';
