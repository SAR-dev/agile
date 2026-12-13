-- Dedupe open history rows (keep the newest per issue) before the
-- one-open-row-per-issue unique index replaces the per-sprint one.
UPDATE "sprint_issue_history" h SET "removed_at" = now()
WHERE h."removed_at" IS NULL AND EXISTS (
  SELECT 1 FROM "sprint_issue_history" newer
  WHERE newer."issue_id" = h."issue_id" AND newer."removed_at" IS NULL
    AND (newer."added_at", newer."id") > (h."added_at", h."id")
);--> statement-breakpoint
-- Backfill legacy NULL checklist ranks in creation order per issue.
UPDATE "issue_checklist_items" i SET "rank" = 'a' || lpad(to_hex(rn.r), 6, '0')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "issue_id" ORDER BY "created_at", "id") AS r
  FROM "issue_checklist_items"
  WHERE "rank" IS NULL
) rn
WHERE i."id" = rn."id" AND i."rank" IS NULL;--> statement-breakpoint
DROP INDEX "sprint_issue_history_open_idx";--> statement-breakpoint
ALTER TABLE "issue_checklist_items" ALTER COLUMN "rank" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sprint_issue_history_open_idx" ON "sprint_issue_history" USING btree ("issue_id") WHERE "sprint_issue_history"."removed_at" is null;