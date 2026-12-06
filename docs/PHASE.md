# Current phase

**Phase 3: Issues Core — complete** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `db-schema-drizzle`, `permissions`, `design-system`, `testing`

## Goal

Full issue lifecycle without boards yet.

## Tasks

- [x] Create issue (quick-create dialog, `C` shortcut), edit inline, delete/archive
- [x] Types, priority, status, assignee, labels, estimate, due date
- [x] Parent and child: epics → issues → subtasks, with server-side validation (no cycles, no cross-project parents, subtasks cannot have children)
- [x] Child list with progress bar and "Add child"; breadcrumb on children
- [x] TipTap description editor
- [x] Issue detail as right-side panel plus full-page route
- [x] `issue_events` activity log and activity tab
- [x] Watchers; auto-watch on create, assign, comment
- [x] Basic issue list page
- [x] Wire the mock-backed issue/board pages to the real schema and scoped queries

## Done when

Issues can be created, nested, edited and tracked; invalid hierarchy is rejected; activity history is accurate.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted below.

## Notes / decisions made during this phase

- Real Postgres/Drizzle schema and migrations, Docker Compose/Caddy, bootstrap CLI, worker, SMTP templates, health check, backup/restore scripts.
- Invitation-only auth: login codes, sessions, TOTP/recovery codes, invites, rate limits, route handlers; 38 auth tests pass against the real test database.
- Permissions, scoped workspace/project/invite services, server actions; 31 permission tests pass.
- Workspace/project/invite/settings UI now calls the real API/actions. Issue list, full issue page, board, backlog and epics now call the real issue service; wiki, search, notifications, sprints, AI and storage screens still use the in-memory mock API and are phased in later.
- Phase 3: workspace-scoped issue service with transactional number allocation, fractional rank, hierarchy validation, activity events and watchers; 11 new integration tests. Total: 95 tests pass.
- 95 tests pass in total (38 auth, 31 permissions, 11 issues, 9 mock API, 6 user-agent), plus Biome, TypeScript, production build and Docker build verification.
- Mock-server CI workflow drives all 38 planned routes with Playwright and uploads screenshots as an artifact. See `UI_CHECKLIST.md` for UI sign-off.

**Manual security review required** before any deployment: auth hashing and timing-safe comparisons, invite transaction, TOTP replay window, cookie attributes (including `__Host-` + `Secure` on localhost), and rate-limit behaviour.

---

Next: **Phase 4 — Comments, Replies, Mentions, Notifications** (see `docs/project-plan.md` section 6).
