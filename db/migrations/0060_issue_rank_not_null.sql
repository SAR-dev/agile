-- Backfill legacy NULL ranks before enforcing NOT NULL. Fixed-width hex
-- suffixes ('a000001', 'a000002', ...) sort in creation order under
-- COLLATE "C" and sit after the short fractional keys ('a0', 'a1', ...)
-- already in use; the app also tie-breaks ordering by id.
UPDATE "issues" AS i
SET "rank" = 'a' || lpad(to_hex(rn.r), 6, '0')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "project_id" ORDER BY "created_at", "id") AS r
  FROM "issues"
  WHERE "rank" IS NULL
) AS rn
WHERE i."id" = rn."id" AND i."rank" IS NULL;--> statement-breakpoint
ALTER TABLE "issues" ALTER COLUMN "rank" SET NOT NULL;
