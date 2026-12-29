<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Mock API: keep it in step with routes and features

There is no separate mock-server process: the mock server is the read-only
fixture API at `/api/mock/[...path]` (`app/api/mock/[...path]/route.ts`) backed
by `lib/mock/api.ts` + `lib/mock/data/*` + `lib/mock/types.ts`, documented in
README.md ("Demo data and local services"). It exists so demos, the screenshot smoke
job and tests can rely on stable shapes without Postgres; the mock AI provider
lives at `/api/mock/ai/v1/chat/completions`.

**Whenever you add or change a feature or route, decide in the same change
whether the mock surface needs a matching update** — a new page/API resource,
a changed return shape, a new enum/kind value, or new fixture data a demo
would need. If it does, update all of these together, in the same commit:

1. `lib/mock/types.ts` — mirror the real shape from `lib/**` (service return
   types, schema enums); do not invent a divergent shape.
2. `lib/mock/data/*` — fixture rows, scoped by `workspaceId` like the rest.
3. `lib/mock/api.ts` — accessor with the same scoping/alias rules (`demo`→
   `acme`, `DEMO`→`ENG`, `DOCS`→`AUTH`).
4. `app/api/mock/[...path]/route.ts` — path case + the doc comment path list.
5. `docs/mock-api.md` — the endpoint example list (tests assert every documented
   endpoint is served), linked from `README.md`.
6. `tests/mock-api.test.ts` / `tests/mock-route.test.ts` — coverage for the
   new endpoint, including unknown-workspace/unknown-key 404 and empty cases.

Intentionally uncovered (do not add without a reason): all mutations — the
mock API is read-only (`/api/v1` writes such as ticket status changes, sprint
start/complete, token revoke and wiki page creation have no mock equivalent),
and search is substring-only (the mock does not parse JQL). Meeting action items are also left out on purpose: the mock's `Meeting` mirrors `MeetingListItemView` (counts only), and the rows live on `MeetingDetailView`, which has no mock endpoint — add them together with a detail endpoint if a demo ever needs one. The personal
iCalendar feed (`/api/feed/<token>.ics`) also has no mock equivalent: its
token is a per-user credential, not fixture data. The feedback board (`/feedback`) is left out: it belongs to no workspace and is mostly mutations. Saved AI chats are left out: they are private per-user data. Personal to-dos (`/w/[ws]/todos`) are left out too: they are private per-user data. Day plan (`/w/[ws]/day-plan`) and its team view (`/w/[ws]/team-now`) are left out for the same reason (docs/reports/day-plan.md, "Mock fixtures").

Known gaps as of the last audit — add fixtures when you next touch that area:
ticket relations/links and activity feed, per-sprint burndown series and scope
changes, wiki page comments/reactions/backlinks, notification preferences,
workspace AI settings fixture, account 2FA/preference fields on `Person`.
If you close one of these, delete it from this list.
