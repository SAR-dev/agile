-- Workspace meetings cutover: start fresh. Every meeting that exists now was created inside a project
-- under the old model. Archive them (rows, agenda pages and files stay for audit and show under
-- "Show archived") rather than deleting anything. Meetings created after this migration are workspace
-- meetings; already-archived rows keep their original archive time and author.
UPDATE "meetings" SET "archived_at" = now(), "archived_by" = "created_by" WHERE "archived_at" IS NULL;
