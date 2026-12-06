# Current phase

**Phase 3: Issues Core** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills to use: `db-schema-drizzle`, `permissions`, `design-system`, `testing`

## Goal

Full issue lifecycle without boards yet.

## Tasks

- [ ] Create issue (quick-create dialog, `C` shortcut), edit inline, delete/archive
- [ ] Types, priority, status, assignee, labels, estimate, due date
- [ ] Parent and child: epics → issues → subtasks, with server-side validation (no cycles, no cross-project parents, subtasks cannot have children)
- [ ] Child list with progress bar and "Add child"; breadcrumb on children
- [ ] TipTap description editor
- [ ] Issue detail as right-side panel plus full-page route
- [ ] `issue_events` activity log and activity tab
- [ ] Watchers; auto-watch on create, assign, comment
- [ ] Basic issue list page
- [ ] Wire the mock-backed issue/board pages to the real schema and scoped queries

## Done when

Issues can be created, nested, edited and tracked; invalid hierarchy is rejected; activity history is accurate.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects

Caveats: deployment of the empty app to the server over HTTPS and Playwright end-to-end coverage are still follow-ups, and the auth code needs the manual security review noted below.

## Notes / decisions made during this phase

Phases 0–2 were implemented on this branch:

- Real Postgres/Drizzle schema and migrations, Docker Compose/Caddy, bootstrap CLI, worker, SMTP templates, health check, backup/restore scripts.
- Invitation-only auth: login codes, sessions, TOTP/recovery codes, invites, rate limits, route handlers; 38 auth tests pass against the real test database.
- Permissions, scoped workspace/project/invite services, server actions; 31 permission tests pass.
- UI flows for login, magic link, invite acceptance, 2FA, sessions, workspace picker, projects, members, invites and project settings now call the real API/actions. Issue, board, wiki and later screens still use the in-memory mock API and are phased in later.
- 84 tests pass in total (38 auth, 31 permissions, 9 mock API, 6 user-agent), plus Biome, TypeScript, production build and Docker build verification.

**Manual security review required** before any deployment: auth hashing and timing-safe comparisons, invite transaction, TOTP replay window, cookie attributes (including `__Host-` + `Secure` on localhost), and rate-limit behaviour.

---

How to use this file: when a phase starts, copy its tasks and "done when" from `docs/project-plan.md` section 6.
Tick tasks as they are finished. When the phase ends, reset the file for the next phase.
