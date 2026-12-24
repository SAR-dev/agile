# Ticket terminology and development-phase data policy

The product-wide rename of the **issue** concept to **ticket**, the rename of **My day** to **Day plan**, and the removal of demo mode were applied globally on `develop` (branch `feat/issue2ticket`, merged in `633ce35c`).

**No database backfill is required. The app is still in the development phase.** There is no data migration from old `issue*` names, no dual-write period, and no backwards-compatibility aliases in code, routes, API shapes or i18n keys. Databases are recreated from the current migration chain and seeded fresh; any older development database must be dropped and re-migrated, not upgraded in place.

## What changed

- Database: 15 tables (`tickets`, `ticket_labels`, `ticket_links`, `ticket_watchers`, `ticket_events`, `ticket_checklist_items`, `ticket_field_values`, `ticket_templates`, `ticket_types`, `ticket_dev_links`, `ticket_due_alerts`, `sprint_ticket_history`, `page_issue_refs` → `page_ticket_refs`), all `issue_id` columns, enums (`ticket_priority`, `ticket_event_type`, `'ticket'` values in `work_plan_source`, `mention_source`, `todo_source_type`), triggers, CHECKs, GIN/trigram indexes, generated `search_vector` columns and `db/handwritten-migrations.json`.
- Code: 823 files, 98 renamed paths, `lib/tickets/*`, `components/tickets/*`, `ticket:*` permission actions, `ticket.created`/`ticket.status_changed` automation triggers, `/tickets`, `/api/v1/.../tickets`, `ticketKey`, `formatTicketKey`, `parseTicketKey`, `ticketKeySchema`.
- Day plan: `/w/[ws]/day-plan`, `lib/day-plan/*`, `components/day-plan/*`, `dayPlanNoticeSeen` (`user_settings.day_plan_notice_seen`), en/ja catalogs.
- Demo mode removed: `DEMO_MODE`, demo roles/codes/banner, demo seed profile, `pnpm demo:reset`, demo docs and fixtures. `pnpm seed` and `pnpm seed:base` both load the single base development fixture.
- Project keys and the `<PROJECT>-<NUMBER>` key format (`DEMO-12`) were intentionally preserved — only the concept name changed. Zod's own API names (`ZodIssue`, `addIssue`, `error.issues`) remain because they belong to the library.

## Data reset procedure for a development database

```bash
# Recreate the database, then apply all migrations and seed the base fixture.
docker exec jira-wiki-postgres-1 psql -U postgres -c "DROP DATABASE IF EXISTS agile_prod;"
docker exec jira-wiki-postgres-1 psql -U postgres -c "CREATE DATABASE agile_prod OWNER postgres;"
COMPOSE="docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml"
$COMPOSE run --rm app node migrate.js
```

Do **not** backfill or rename rows in an existing pre-rename database; it is not supported during development.
