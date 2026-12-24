---

name: db-schema-drizzle
description: Database rules and Drizzle ORM patterns for the lightweight Jira + wiki project (PostgreSQL 16, citext, fractional ranking, soft delete, triggers). Use this skill whenever you add or change a table, column, index, enum, migration, seed, query, transaction, ticket number allocation, ordering or rank logic, or search column, and whenever you write code that reads or writes the database.
---

# Database and Drizzle

The live schema is described in `docs/architecture.md` (Data model) and defined in `db/schema/*.ts`. If the docs and the schema disagree, stop and ask rather than quietly changing it.

## Layout

```
db/schema/        one file per domain: identity.ts, workspaces.ts, projects.ts, tickets.ts, sprints.ts,
                  comments.ts, attachments.ts, wiki.ts, notifications.ts, enums.ts,
                  admin.ts, announcements.ts
db/migrations/    generated SQL plus hand-written custom SQL
db/index.ts       drizzle client
db/seed.ts        demo data (never real people)
```

## Conventions

- Primary keys: `uuid("id").primaryKey().defaultRandom()`. Join tables use composite primary keys.
- Timestamps: `timestamp("created_at", { withTimezone: true }).notNull().defaultNow()`. Mutable tables also have `updated_at`, kept by the shared `set_updated_at()` trigger.
- Emails: `citext` via a Drizzle `customType`; always stored lowercase.
- Enums: `pgEnum` in `enums.ts`, matching the values created in `db/migrations/`.
- Rich text: `jsonb` plus a plain-text twin column (`description_text`, `body_text`, `content_text`) written in the same transaction.
- Ordering: `rank text COLLATE "C"` (fractional indexing). Use one helper `rankBetween(a, b)` from `lib/rank.ts` (built on the `fractional-indexing` package). Never renumber a whole list on a normal move.
- Soft delete: tickets, comments, pages, page comments, attachments use `deleted_at`. Read paths filter with `isNull(table.deletedAt)`; never hard-delete these rows in app code.
- Foreign keys: author and actor references are `ON DELETE RESTRICT`; workspace and project children cascade. Users are deactivated, never deleted.

## Migrations

1. Change the Drizzle schema, run `pnpm drizzle-kit generate`.
2. Read the generated SQL. Check indexes, defaults, constraints, and that nothing drops data.
3. Things Drizzle cannot express go into a custom migration (`drizzle-kit generate --custom`): extensions (`citext`, `pg_trgm`), generated `tsvector` columns, GIN indexes, partial unique indexes, CHECK constraints that use functions, and triggers.
4. Apply to the local dev database and run the tests.
5. A human reviews every migration before it is applied anywhere else.
   Never edit a migration that has already been applied; add a new one.

## Rules that live in the database

Partial unique index for one active sprint per project; CHECK constraints for epic and subtask parents; trigger `tickets_validate_parent`; trigger setting `resolved_at`; reply-depth triggers on `comments` and `page_comments`; page parent same-space trigger; canonical ordering CHECK for `relates` links; attachment single-parent CHECK. When you implement one, also write a test that tries to break it with raw SQL.

## Query rules

- **Workspace scope on every query.** Join tenant tables through `projects.workspace_id` and call `assertCan()` from `lib/permissions/can.ts` (see `lib/wiki/service.ts` for the pattern). There is no `lib/db/scope.ts` helper; never fetch by id alone.
- Use a transaction for any operation that writes more than one row or must read-then-write.
- Avoid N+1 queries: use joins or Drizzle relational queries with `with`. List endpoints are always paginated (cursor on `created_at, id` or on `rank`).
- Select only needed columns for lists (no `description_json` in list queries).

## Ticket number allocation

Allocate numbers inside the create transaction so concurrent creates never collide:

```ts
const [row] = await tx
  .update(projects)
  .set({ nextTicketNumber: sql`${projects.nextTicketNumber} + 1` })
  .where(eq(projects.id, projectId))
  .returning({ number: sql<number>`${projects.nextTicketNumber} - 1` });
```
The returned value is the number to use. Add a test that creates tickets concurrently and checks for unique, gap-free numbers.

## Search columns

`search_vector` columns are generated in SQL (`simple` configuration; see `docs/architecture.md`). Do not maintain them in application code. Ticket keys such as `ENG-42` are resolved by direct lookup (project key and number), not by full-text search.

## Adding a table: checklist

- Columns, types, defaults and constraints match the plan (or the plan is updated first)
- Indexes for every foreign key and for the main list query
- Workspace ownership is reachable (directly or through a parent) so scoping works
- Soft delete or cascade decided and written down
- Factory added in `tests/factories`, plus a constraint test
- Permissions: which `can()` action covers it

## Do not

- Store tokens, codes, or secrets in plaintext (hash or encrypt; see `auth-and-sessions`).
- Use serial or integer ids, or expose sequential ids.
- Put a rule only in the client or only in a UI check when the plan says the database enforces it.
- Use raw string concatenation in SQL; use parameters or Drizzle's `sql` template.
- Run schema changes against anything other than the dev database.
