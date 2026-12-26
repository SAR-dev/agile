-- 0002 capped attachments at 25 MiB; upload settings allow up to 1 GiB.
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_size_cap_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_cap_check" CHECK ("attachments"."size_bytes" <= 1073741824);
