# E2E Test Plan for Production Release

**Repo:** `SAR-dev/agile` · **Branch:** `feat/admin-controls` (HEAD `1fa2021`)
**Stack:** Next.js 16 (App Router), Postgres 16, pg-boss worker, RustFS (S3), SMTP, Caddy, Playwright

> **How this was produced:** static review of the code, docs, CI and the 8 existing specs (31 tests). I did **not** run the suite or the app (no Postgres/RustFS/Mailpit here). Anything marked **(verify)** is a suspicion from reading code that should be confirmed by running it.

---

## 1. Summary

| Area                     | State                                                                                                                                                                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E suite                | 110 tests passing + 1 load test skipped locally, 25 specs — all green against `next dev` + Postgres/RustFS/Mailpit/worker; CI runs the load test against the production build. 298 unit/integration tests green; `pnpm build` green. Production K-series verified on the release image with Caddy/TLS.    |
| Biggest test gaps        | Older gaps (invites, magic link, 2FA, logout, admin lifecycle, deactivation, archived workspaces) are now covered. Every scenario row is now covered. K8 fuzz and K9 load checks are complete. K7 (IP spoofing) is fixed: Caddy overwrites X-Forwarded-For and the app only trusts it with TRUST_PROXY=1. |
| Existing tests           | Duplicates trimmed, false-pass assertion fixed, brittle count assertion replaced, smoke route list extended (§3). WebKit runs in CI via `E2E_WEBKIT=1`.                                                                                                                                                   |
| Missing/at-risk features | B1–B4 resolved (CSP, archived scoping, digest job, documented size limit); four further defects found by the new tests (cookie clear, board DnD, per-workspace quota, admin 2FA error) were fixed.                                                                                                        |

**Release gate:** all **P0** scenarios pass in CI against a production build (`pnpm build && pnpm start`) before tagging a release. `release.yml` now waits for a green CI run on the tagged commit (§3). The K-series still needs a Docker/Caddy release-image run.

Priority legend: **P0** = must pass to ship · **P1** = should pass, or accept a known risk · **P2** = nice to have.
Status legend: ✅ covered today · 🟡 partial · ❌ not covered.

---

## 2. Scenarios

### A. Authentication and sessions

| ID  | Pri | Scenario                                                                                                                         | Status                                        |
| --- | --- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| A1  | P0  | Login with a known email: code arrives, correct code lands on `/w`                                                               | ✅ `login.spec`                               |
| A2  | P0  | Unknown email: same page, no email sent                                                                                          | ✅ `login.spec`                               |
| A3  | P0  | **Wrong code** shows an error and creates no session; 5th wrong attempt locks the code                                           | ✅ `auth-session.spec`                        |
| A4  | P0  | **Expired code** (>10 min) is rejected                                                                                           | ✅                                            |
| A5  | P0  | **Resend** respects the cooldown; the old code stops working after resend                                                        | ✅                                            |
| A6  | P0  | **Magic link** (`/auth/magic/[token]`) signs in once; reusing the link fails                                                     | ✅                                            |
| A7  | P0  | **Logout** clears the cookie; Back button / protected URL redirects to `/login`                                                  | ✅                                            |
| A8  | P0  | **Rate limiting** on login-code and verify-code returns 429 with a friendly message (use a real client IP, not a spoofed header) | ✅                                            |
| A9  | P1  | Signed-out visit to `/w/demo`, `/admin`, `/account/*` redirects to `/login` and returns to the target after login                | ✅ `remaining-p1.spec`                        |
| A10 | P1  | Session cookie is `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax` when served over HTTPS (run against the Caddy/TLS stack)       | ✅ `auth-session.spec` (flags) + K-series TLS |

### B. Two-factor authentication

| ID  | Pri | Scenario                                                                                        | Status                 |
| --- | --- | ----------------------------------------------------------------------------------------------- | ---------------------- |
| B1  | P0  | User enables 2FA in **Account → Security** (QR/secret, confirm code, sees recovery codes)       | ✅                     |
| B2  | P0  | Login with 2FA: code step then TOTP step on `/login/2fa`; wrong TOTP rejected                   | ✅ `two-factor.spec`   |
| B3  | P0  | Login with a **recovery code**; the same code cannot be reused                                  | ✅                     |
| B4  | P0  | Session with `mfaPending` cannot reach any `/w/*` or `/admin/*` page                            | ✅                     |
| B5  | P1  | Disable 2FA requires a fresh code; regenerate recovery codes invalidates the old set            | ✅                     |
| B6  | P0  | **System admin without 2FA configured cannot finish login** via either email code or magic link | ✅ `auth-session.spec` |

### C. Invitations and onboarding

This is the only way users get in; `invite.spec.ts` now covers the full accept flow.

| ID  | Pri | Scenario                                                                                                           | Status                                                                       |
| --- | --- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| C1  | P0  | Owner invites a new email from **Settings → Invites**; invite email arrives in Mailpit with a working link         | ✅                                                                           |
| C2  | P0  | New person opens the link, email is prefilled and read-only, **name is required**, accepts, lands in the workspace | ✅                                                                           |
| C3  | P0  | Invite link is single-use; a second open shows a clear error                                                       | ✅                                                                           |
| C4  | P0  | Revoked invite link fails; resent invite invalidates the earlier link                                              | ✅                                                                           |
| C5  | P0  | Expired invite fails with a clear message                                                                          | ✅                                                                           |
| C6  | P1  | Existing user accepts an invite to a second workspace after signing in; both workspaces appear                     | ✅ `remaining-p1.spec`                                                       |
| C7  | P0  | Member (non-owner) cannot open `/w/demo/settings/invites` or call invite actions                                   | ✅ `invite.spec` (read-only UI; server actions covered by integration tests) |
| C8  | P1  | Inviting an already-active member or a deactivated user is handled without leaking account existence               | ✅ `remaining-p1.spec`                                                       |
| C9  | P0  | There is **no public signup**: `/signup`, `/register` return 404; the marketing page has no signup CTA             | ✅ `invite.spec`                                                             |

### D. Workspace and member management

| ID  | Pri | Scenario                                                                                                                 | Status                          |
| --- | --- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| D1  | P0  | Owner changes a member's role (member → owner → member) and the UI reflects it                                           | ✅                              |
| D2  | P0  | Owner removes a member; that person immediately loses access                                                             | ✅                              |
| D3  | P0  | **Last owner cannot be demoted or removed (or the UI explains what happens)** — `assertNotLastOwner()` plus e2e UI guard | ✅ `invite.spec`                |
| D4  | P1  | Owner updates workspace name/settings; change appears in the shell                                                       | ✅ `workspace-settings-p1.spec` |
| D5  | P1  | Owner creates, edits and archives a project; project key rules enforced                                                  | ✅ `workspace-settings-p1.spec` |
| D6  | P1  | Labels: create, rename, delete; deletion removes the label from issues                                                   | ✅ `workspace-settings-p1.spec` |
| D7  | P1  | Storage page shows usage and largest files; matches uploaded data                                                        | ✅ `workspace-settings-p1.spec` |

### E. Issues

| ID  | Pri | Scenario                                                                                                                             | Status                  |
| --- | --- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| E1  | P0  | Create issue (keyboard + top bar), correct key, opens with right fields                                                              | ✅                      |
| E2  | P0  | Edit summary, description (formatting survives reload), status, assignee, priority, type, estimate, due date                         | ✅ `issue-flow-p0.spec` |
| E3  | P0  | Stale edit shows a conflict message and does not overwrite                                                                           | ✅ `issue-flow-p0.spec` |
| E4  | P0  | Comments: post, edit, delete, reply, mention, reaction                                                                               | ✅ `issue-flow-p0.spec` |
| E5  | P0  | Mention notifies the mentioned user (in-app) and adds them as watcher                                                                | ✅                      |
| E6  | P0  | Attachments: upload, preview, download, delete; double-drop uploads once                                                             | ✅                      |
| E7  | P0  | **Attachment limits**: file >25 MB and executable extensions are rejected with a clear message; workspace quota exceeded is rejected | ✅                      |
| E8  | P0  | **Attachment download is permission-gated**: outsider and signed-out get 403/401; signed URL is short-lived                          | ✅                      |
| E9  | P1  | Link issues (blocks / is blocked by / relates / duplicates) and see the blocked badge                                                | ✅ `issue-wiki-p1.spec` |
| E10 | P1  | Watch / unwatch                                                                                                                      | ✅ `issue-wiki-p1.spec` |
| E11 | P1  | Sub-task inherits the parent's sprint; epics page lists children                                                                     | ✅ `issue-wiki-p1.spec` |
| E12 | P1  | Soft delete (archive) removes the issue from board/list/search but keeps activity                                                    | ✅ `issue-wiki-p1.spec` |
| E13 | P0  | Description XSS: paste `<script>`, `<img onerror>`, `javascript:` links; nothing executes on view                                    | ✅                      |
| E14 | P1  | Issue created from the side sheet and from the full page show identical data                                                         | ✅ `issue-wiki-p1.spec` |

### F. Board, backlog, list, sprints

| ID  | Pri | Scenario                                                                                     | Status                                       |
| --- | --- | -------------------------------------------------------------------------------------------- | -------------------------------------------- |
| F1  | P0  | Board columns/counts render; **dragging a card changes status and persists**                 | ✅ `board-dnd.spec`                          |
| F2  | P0  | Backlog: drag to reorder and move between sprint/backlog; order survives reload              | ✅ `board-dnd.spec`                          |
| F3  | P0  | Sprint plan → start → complete, unfinished issues roll back                                  | ✅                                           |
| F4  | P0  | Second active sprint in the same project is refused (concurrent clicks covered by unit test) | ✅ `board-dnd.spec`                          |
| F5  | P1  | Complete sprint with "move to another / new sprint" options                                  | ✅ `remaining-p1.spec`                       |
| F6  | P1  | Sprint report: committed/completed points, burndown, scope changes                           | ✅ `remaining-p1.spec`                       |
| F7  | P1  | Issues list: sort, group, columns, quick filters, saved filter survives reload               | ✅ `workspace-settings-p1.spec`              |
| F8  | P1  | Bulk action bar: multi-select, change status/assignee                                        | ✅ `workspace-settings-p1.spec`              |
| F9  | P1  | **Large project (500+ issues)** list/board/backlog stay usable (see §4: no pagination)       | ✅ `prod-smoke.spec` (8s for all four views) |

### G. Wiki

| ID  | Pri | Scenario                                                                                               | Status                   |
| --- | --- | ------------------------------------------------------------------------------------------------------ | ------------------------ |
| G1  | P0  | Create space; create page; edit → publish → reload                                                     | ✅ `wiki-lifecycle.spec` |
| G2  | P0  | Concurrent publish: second editor gets a conflict, can compare and overwrite                           | ✅ `wiki-lifecycle.spec` |
| G3  | P0  | Version history: view, diff, restore                                                                   | ✅                       |
| G4  | P0  | Space access matrix: none / view / edit / admin enforced on read, edit, history and the search results | ✅ `wiki-lifecycle.spec` |
| G5  | P1  | Inline and page comments: add, reply, resolve                                                          | ✅ `wiki-p1.spec`        |
| G6  | P1  | `KEY-42` renders a live chip; the issue shows "Mentioned in"                                           | ✅ `wiki-p1.spec`        |
| G7  | P1  | Move/nest/reorder pages; archive and restore page and space                                            | ✅ `wiki-p1.spec`        |
| G8  | P1  | Templates: create and use                                                                              | ✅ `wiki-p1.spec`        |
| G9  | P1  | Draft autosave survives reload and is discarded on cancel                                              | ✅ `wiki-p1.spec`        |

### H. Search, notifications, account

| ID  | Pri | Scenario                                                                                                   | Status                                           |
| --- | --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| H1  | P0  | Full-text search for issues and pages; exact key redirects; wiki pages the user cannot access never appear | ✅                                               |
| H2  | P1  | `⌘K` palette: search, jump actions                                                                         | ✅                                               |
| H3  | P0  | Notification bell → inbox: unread count, mark one / all read, links open the right item                    | ✅                                               |
| H4  | P1  | Notification preferences (in-app/email) are respected: a muted event sends no email                        | ✅ `account-admin-p1.spec`                       |
| H5  | P0  | Notification **email is actually delivered** by the worker (assignment/mention)                            | ✅                                               |
| H6  | P1  | Profile: change name, upload avatar (type/size checks)                                                     | ✅ name/timezone persist; avatar validation only |
| H7  | P1  | Sessions table lists current session; **revoke another session and that browser is signed out**            | ✅ `account-admin-p1.spec`                       |

### I. System admin

| ID  | Pri | Scenario                                                                                                                                            | Status                                                          |
| --- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| I1  | P0  | Admin signs in with 2FA and sees all five `/admin` sections                                                                                         | ✅                                                              |
| I2  | P0  | Non-admin (member, owner, outsider, signed-out) gets "not found" on every `/admin/*` route **and every admin server action is rejected**            | ✅ `admin-lifecycle.spec`; actions covered by integration tests |
| I3  | P0  | **Deactivate user**: their open session is revoked immediately, login is refused, they receive the same generic response; reactivate restores login | ✅ `admin-lifecycle.spec`                                       |
| I4  | P0  | **Revoke sessions**: target user's browser is signed out                                                                                            | ✅                                                              |
| I5  | P0  | **Reset 2FA**: user can log in without TOTP and re-enrol                                                                                            | ✅                                                              |
| I6  | P0  | **Archive workspace**: members lose access to pages **and** to direct server-action / attachment-download calls (see §4 B2)                         | ✅ `tenant-isolation.spec`                                      |
| I7  | P0  | Restore workspace returns access                                                                                                                    | ✅                                                              |
| I8  | P1  | Set / clear attachment quota; the next upload over quota fails                                                                                      | ✅ UI + upload enforcement                                      |
| I9  | P0  | Announcement: publish, appears for signed-in users, **deactivate** removes it, expired `endsAt` hides it, signed-out never sees it                  | ✅ `admin-lifecycle.spec`                                       |
| I10 | P1  | Health page reflects DB / storage / job queue; shows "down" when storage is stopped                                                                 | ✅ page + service down-state tests                              |
| I11 | P0  | **Audit trail**: each admin action above creates an `admin_audit` row and it is visible in the admin overview                                       | ✅                                                              |
| I12 | P0  | Admin without membership can open any workspace; opening is audited (deduped per minute)                                                            | ✅                                                              |
| I13 | P0  | Admin cannot self-promote or promote others from any HTTP/UI path (only `cli.js`)                                                                   | ✅                                                              |

### J. Marketing, system pages, errors

| ID  | Pri | Scenario                                                             | Status                                   |
| --- | --- | -------------------------------------------------------------------- | ---------------------------------------- |
| J1  | P1  | Marketing page signed out; section anchors; signed-in redirect       | ✅                                       |
| J2  | P1  | `/no-access`, `/500`, `/maintenance`, 404 render and give a way back | ✅ `remaining-p1.spec`                   |
| J3  | P0  | `/api/health` returns 200; returns 503 when Postgres is down         | ✅ 200 and 503 verified on release image |
| J4  | P1  | Phone viewport (390px): sign in, create issue, open board, search    | ✅ `remaining-p1.spec`                   |

### K. Production-mode and operations (run against the Docker/Caddy stack, not `pnpm dev`)

| ID  | Pri | Scenario                                                                                                                                                                                               | Status                                                                       |
| --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| K1  | P0  | **Smoke test from the runbook** on the release image: migrate → create workspace → promote admin → setup-admin-2fa → admin login → invite → accept → create/delete issue                               | ✅ runbook smoke on release image                                            |
| K2  | P0  | Security headers present on `/`, `/login`, `/w/*`, `/api/*`: HSTS, `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors`, and a **Content-Security-Policy that restricts scripts** (see §4 B1) | ✅ all headers verified through Caddy                                        |
| K3  | P0  | Attachment upload and download through `files.<DOMAIN>` (presigned URL signature survives Caddy)                                                                                                       | ✅ upload + presigned download via files.localhost                           |
| K4  | P0  | Worker restart mid-queue: queued emails are still delivered                                                                                                                                            | ✅ queued with worker stopped, delivered on start                            |
| K5  | P0  | Backup → restore into scratch DB → login works and an attachment from the RustFS mirror opens                                                                                                          | ✅ scratch DB + mirrored attachment verified                                 |
| K6  | P0  | Roll back to the previous image tag; app boots and `/api/health` is 200                                                                                                                                | ✅ prev → next → prev, health 200 each time                                  |
| K7  | P1  | Rate-limit keys use the real client IP behind Caddy and **cannot be spoofed with a client-sent `X-Forwarded-For`** (Caddy overwrites the header; the app trusts it only with `TRUST_PROXY=1`)          | ✅ `auth-session.spec` + `http.test` (unit)                                  |
| K8  | P1  | Cross-tenant fuzz: for every server action that takes an id, call with a valid id from workspace B while signed in to workspace A; all must fail                                                       | ✅ systematic action fuzz (`tests/permissions/cross-tenant-actions.test.ts`) |
| K9  | P1  | Basic load check: 50 concurrent users on board/list/search, p95 under target, no 5xx                                                                                                                   | ✅ 50 concurrent users, p95 < 5s, no 5xx                                     |

---

## 3. Changes to the existing e2e suite

All items below are applied; the suite went from 31 to 82 tests and is green.

### Remove, merge or trim

| File / test                                                              | Action                                       | Result                                                                                                                             |
| ------------------------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `issue-flow` → "keeps description formatting across save and reload"     | Merge into the new E2E field-formatting test | ✅ Removed here; `issue-flow-p0.spec.ts` asserts bold formatting survives save + reload.                                           |
| `issue-flow` → "creates an issue with only the keyboard"                 | Remove duplicate                             | ✅ Removed; keyboard create is exercised by the helper used across the suite.                                                      |
| `roles` → "a system admin without membership can access every workspace" | Trim `/admin` assertions                     | ✅ Removed; `admin-lifecycle.spec.ts` covers every admin section.                                                                  |
| `browser-scenarios` → "core pages load without uncaught client errors"   | Keep, extend                                 | ✅ Added `/admin/*`, `/account/*`, `/w/demo/notifications`, sprints, epics. Expected admin 404s are ignored only for those routes. |

### Rewrite (false-pass risk)

| Test                                         | Fix                                               | Result                                                                                        |
| -------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `roles` → "a user denied space access…"      | Assert the exact denied state and HTTP status     | ✅ Asserts the `Page not found` heading and the streamed 200 status (documented in the test). |
| `issue-flow` → "pastes or browses one file…" | Rename                                            | ✅ Now "uploads one file with the picker".                                                    |
| `issue-ui-fixes` (all)                       | Drop audit numbers; replace brittle text counting | ✅ Titles cleaned; field assertion now uses `getByRole("button")` per viewport.               |

### Guard and harden

- ✅ **DB-host guard.** `e2e/db-guard.ts` checks the host at import time (`localhost`/`127.0.0.1`/`::1` or `E2E_ALLOW_DB=1`); `e2e/global-setup.ts` and every DB-writing helper in `e2e/helpers.ts` use its `TEST_DATABASE_URL`.
- ✅ **Retries and traces.** `playwright.config.ts` uses `retries: 1` in CI, `0` locally, and `trace: "retain-on-failure"`.
- ✅ **WebKit.** CI installs Chromium + WebKit and runs `login`, `issue-flow-p0` and `sprint-cycle` in WebKit via `E2E_WEBKIT=1` (local runs stay Chromium-only).
- ✅ **Release gate.** `release.yml` checks the tagged commit's GitHub Actions checks before publishing the image.
- ✅ **K-series on the release image.** K1–K6, K7 and the 503 health check passed; see §5. K8 fuzz and K9 load checks are complete.

---

## 4. Missing or at-risk features

### Blockers (resolve, or consciously accept in writing, before production)

**B1. ✅ DONE — Content-Security-Policy from the app.** `proxy.ts` sets a static CSP on every response at request time (so the Docker image sees runtime `RUSTFS_PUBLIC_ENDPOINT`); `script-src 'self' 'unsafe-inline'` is required for Next's inline Flight scripts and `style-src` for React inline styles, with `unsafe-eval` only in dev. A nonce was rejected because `cacheComponents` enables PPR, which Next's CSP guide says is incompatible with nonces. `docker/Caddyfile` no longer emits a competing `frame-ancestors` CSP. E13 is covered locally; K2 CSP and all Caddy-only headers were verified on the release image. (Original: no app CSP, only Caddy's `frame-ancestors 'none'`.)

**B2. ✅ DONE — Archived workspaces enforced in the session context.** `getCtx()` now joins `workspaces`, excludes `archivedAt` for members and keeps the rows for system admins (their privileged access remains audited). `tests/permissions/ctx.test.ts` covers member/admin/pending-MFA cases. I6 and K8 are covered by `tenant-isolation.spec.ts` and the new action-level cross-tenant test suite. (Original: all memberships were loaded with no archived filter, so server actions and attachment downloads could still authorize against an archived workspace.)

**B3. ✅ DONE — Daily digest job built.** `lib/notifications/digest.ts` batches unread, email-enabled notifications per user/workspace, clears disabled/read rows, claims rows atomically (idempotent), and enqueues one `email.send` job via `emails/digest.ts`. `worker.js` schedules `notification.digest` at 08:00 UTC and calls `POST /api/jobs/digest` with a bearer secret; `handleEmail` now marks single-notification emails delivered so catch-up cannot resend them. Tests: `tests/notifications/digest.test.ts`, `tests/worker/digest.test.ts`, updated bus test. The UI copy now says 08:00 UTC: `user_settings.timezone` is not saved by any action, so per-timezone delivery remains a follow-up. (Original: setting existed, no worker job.)

**B4. 🟡 Documented — bounded list windows.** `docs/decisions.md` now states the hard operational limit: 50 issues per view (service cap 200, search 20 per tab), supported up to 500 active issues per project; above that archive or split projects. F9 validated a 500-issue project and K9 validated 50 concurrent users on board/list/search. (Original: no UI pagination and no documented limit.)

### Important, should be addressed soon after launch

- **Account/data lifecycle.** No account deletion, user data export or workspace export. Needed for GDPR-style requests; today only soft delete exists.
- **Last-owner protection (verify).** Confirm that `changeMemberRoleAction` / `removeMemberAction` refuse to leave a workspace with no owner (D3). The system-admin "last admin" case is protected; the workspace case wasn't visible in what I read.
- **Maintenance mode is not wired.** `/maintenance` exists as a page, but I found no code or runbook step that serves it during a deploy. Add a Caddy fallback or a flag.
- **Observability.** Only JSON logs and `/api/health`. No error tracking (e.g. Sentry), no email bounce/failure surfacing (failed `email.send` jobs are only logged), no alerting rules beyond the runbook's disk note.
- **Admin audit visibility.** Audit rows are written (`admin_audit`) but confirm there is a viewer in the admin UI (the mock API has `/api/mock/admin/audit`); if not, operators can only read the DB.
- **Release hygiene.** Runbook says to deploy an immutable tag and never `latest`; `release.yml` also pushes `:latest`. Keep it, but make sure compose can't consume it.
- **Backups are manual cron on the host.** Scripts exist and are good; add a monthly automated restore check (K5) and an alert on failure.
- **Dependency pins.** Several packages use `^` ranges while others are pinned; the lockfile covers CI, but note it for upgrades.

### Intentionally out of scope (don't test, don't advertise)

Public signup, SSO, real-time co-editing, custom workflows, roadmaps, dark mode, per-project roles, third-party integrations, AI. Keep the marketing page inside this list (C9/J1).

---

## 5. Work status

1. ✅ **Blockers and guard.** B1 (CSP), B2 (archived scoping), B3 (digest job) and B4 (documented 500-issue limit) are done; `e2e/db-guard.ts` protects every destructive fixture query.
2. ✅ **P0 specs.** Written: `invite`, `auth-session`, `two-factor`, `admin-lifecycle`, `tenant-isolation`, `attachments-limits`, `wiki-lifecycle`, `board-dnd`, `notifications`, `issue-flow-p0`, `prod-smoke`. All P0 scenarios are covered, including the browser conflict check for E3.
3. ✅ **Existing-suite cleanups and CI hardening.** See §3. All 110 e2e tests pass locally (load test skipped outside CI) and 300 unit/integration tests pass.
4. ✅ **K7 hardening.** Caddy overwrites `X-Forwarded-For` with `{client_ip}`; the app only trusts it when `TRUST_PROXY=1` (set in Docker Compose). Without that flag every unproxied request shares one rate-limit bucket, so a forged header cannot open a new one. E2E and unit tests cover both paths.
5. ✅ **Production verification.** K1–K6, K7 and the 503 health check passed on an isolated release-image stack behind Caddy/TLS (see below). K8 and K9 are complete.

### New spec files (all created)

| File                                | Covers                              |
| ----------------------------------- | ----------------------------------- |
| `e2e/invite.spec.ts`                | C1–C5, C7, C9, D1–D3                |
| `e2e/auth-session.spec.ts`          | A3–A8, B6                           |
| `e2e/two-factor.spec.ts`            | B1–B5                               |
| `e2e/admin-lifecycle.spec.ts`       | I2–I5, I9, I11–I13                  |
| `e2e/tenant-isolation.spec.ts`      | E8, I6, K8 (download/archive cases) |
| `e2e/attachments-limits.spec.ts`    | E7                                  |
| `e2e/wiki-lifecycle.spec.ts`        | G1–G4                               |
| `e2e/board-dnd.spec.ts`             | F1, F2, F4                          |
| `e2e/notifications.spec.ts`         | H1, H3, H5, E5                      |
| `e2e/account-admin-p1.spec.ts`      | H4, H6, H7, I8, I10                 |
| `e2e/issue-wiki-p1.spec.ts`         | E9–E12, E14                         |
| `e2e/wiki-p1.spec.ts`               | G5–G9                               |
| `e2e/workspace-settings-p1.spec.ts` | D4–D7, F7, F8                       |
| `e2e/issue-flow-p0.spec.ts`         | E2, E4, E5, E13                     |
| `e2e/prod-smoke.spec.ts`            | J3, K2 (CSP), F9 (500-issue scale)  |
| `e2e/load.spec.ts`                  | K9 (50 concurrent users)            |

Shared fixtures: `e2e/fixtures.ts`, `e2e/mailpit.ts`, `e2e/db-guard.ts`.

### Production verification (release image, Caddy/TLS)

Run on an isolated Compose project built from `jira-wiki-k7:k7` with Caddy on `https://localhost:18443`, the app on `http://localhost:14000` and RustFS published on `19000`.

| Check             | Result                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1 runbook smoke  | ✅ migrate → CLI create-workspace → promote-admin → setup-admin-2fa → admin code + TOTP login → invite → accept → create/archive issue                          |
| K2 headers        | ✅ HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP and app CSP present on `/`, `/login`, `/w/*`, `/api/*` |
| K3 files host     | ✅ browser upload reached `https://files.localhost:18443`; signed download returned 302 to that host and fetched 200                                            |
| K4 worker restart | ✅ digest job queued with worker stopped (`pgboss.job` created=1), delivered after restart (completed=1, mail received)                                         |
| K5 backup/restore | ✅ `scripts/backup.sh` dump restored into scratch DB by `scripts/restore.sh`; login worked and the RustFS-mirrored attachment bytes and row were present        |
| K6 rollback       | ✅ image tags prev → next → prev; `/api/health` 200 after each recreate                                                                                         |
| K7 spoofing       | ✅ forged `X-Forwarded-For` cannot open a fresh rate-limit bucket                                                                                               |
| J3 health         | ✅ 200 with Postgres running, 503 with it stopped, 200 after restart                                                                                            |

Two production-only defects were found and fixed during these checks: `cli.js create-workspace` omitted `created_by`/`invited_by`, and the standalone worker never configured RustFS bucket CORS. Both now have regression coverage (`tests/cli/workspace.test.ts`; CORS verified on the release image).

### K8 result

`tests/permissions/cross-tenant-actions.test.ts` probes roughly 80 id/slug/key-taking server actions with resources from workspace B while authenticated as a member of workspace A. Every probe returns `not_found`/`forbidden`/`validation` and a follow-up test confirms foreign rows are unchanged. The sweep found and fixed two data-integrity gaps: project `leadId` accepted a user from another workspace, and wiki `baseVersionId` accepted a version from another page/workspace. Also fixed an order-dependent assertion in `tests/wiki/wiki.test.ts`.

### K9 result

`e2e/load.spec.ts` seeds a 500-issue project, creates 50 distinct sessions and fires 50 concurrent GETs at board, issue list and search. Against `pnpm start` the measured p95 was 1.8–3.3 s with zero 5xx; the assertion requires < 5 s by default (`K9_P95_MS` overrides it). The test is opt-in via `E2E_LOAD=1` (set in CI) because `next dev` is substantially slower.

### Account/admin P1 result

`e2e/account-admin-p1.spec.ts` covers H4 (muted email channel keeps the in-app notification without mail), H6 (persisted name/timezone plus avatar type/size checks), H7 (current-session marker and remote revoke), I8 (admin quota set/clear UI) and I10 (health page sections). `tests/admin/health.test.ts` covers down-state branches of `getSystemHealth`. Two product fixes were needed: profile name/timezone now persist via `updateProfileAction`, and notification preference actions revalidate `/account/notifications` so toggles survive a reload.

### Account/admin P1 result

`e2e/account-admin-p1.spec.ts` covers H4 (muted email channel keeps the in-app notification without mail), H6 (persisted name/timezone plus avatar type/size checks), H7 (current-session marker and remote revoke), I8 (admin quota set/clear UI) and I10 (health page sections). `tests/admin/health.test.ts` covers down-state branches of `getSystemHealth`. Two product fixes were needed: profile name/timezone now persist via `updateProfileAction`, and notification preference actions revalidate `/account/notifications` so toggles survive a reload.

### Issue/wiki P1 result

`e2e/issue-wiki-p1.spec.ts` covers links/blocked badge, watch, subtask sprint inheritance, archive/activity and sheet-vs-page parity. `e2e/wiki-p1.spec.ts` covers page comments, KEY refs/backlinks, page/space move-archive-restore, templates and draft autosave. Product fixes made during this batch: subtask creation now omits an unset sprint so inheritance works; wiki space restore and template creation got service/action/UI support; draft autosave reads the current title; issue watch and preference toggles revalidate their pages. Chip authoring is still prototype-only — the test records the ref that publishing a KEY link produces and asserts the rendered chip/backlink.

### Workspace/list P1 result

`e2e/workspace-settings-p1.spec.ts` covers workspace rename (D4), project key validation plus edit/archive (D5), label create/rename/delete propagated to issues (D6), storage usage reflecting an upload (D7), list sort/group/columns/chips/saved-filter reload (F7) and multi-select bulk status/assignee changes (F8). Two UI gaps were implemented: the workspace settings page was read-only (now an owner-editable form) and the bulk action bar existed only on `/showcase` (now wired into the issues list with a selection column and status/assignee dialogs).

### Final P1 batch

`e2e/remaining-p1.spec.ts` covers the last rows: A9 (signed-out redirect with return-to), C6 (existing user joins a second workspace), C8 (already-member and deactivated accounts), F5/F6 (complete sprint with a new-sprint destination and the report), J2 (system pages with a way back) and J4 (phone viewport flow). A10's cookie attributes are asserted in `auth-session.spec` and were exercised over TLS in the K-series.

Product changes in this batch: guarded routes now redirect to `/login?next=…` and the login flow returns to the target (with open-redirect protection tested in `tests/auth/redirect.test.ts`); the maintenance page has a plain link back; the invite sign-in link preserves the invite token.
