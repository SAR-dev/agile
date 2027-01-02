-- Shorten any existing project names that exceed the new 15-character limit
-- before enforcing it, so the constraint applies cleanly to older databases.
UPDATE "projects" SET "name" = left(trim("name"), 15) WHERE char_length(trim("name")) > 15;
--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_name_length_check" CHECK (char_length(trim("projects"."name")) between 1 and 15);