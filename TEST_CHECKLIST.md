# Browser test checklist

Scenarios exercised against the running dev stack (`http://localhost:4000`, seeded `demo` workspace). `[x]` means covered by the automated suite in `e2e/` or `tests/`; `[~]` means partially covered/manual; `[ ]` means not yet covered. Console errors and failed requests are recorded during browser runs, and defects are fixed and re-checked before moving on.

Specs: `admin-controls` (4), `browser-scenarios` (5), `issue-flow` (3), `issue-ui-fixes` (6), `login` (2), `marketing` (3), `roles` (7), `sprint-cycle` (1). Full suite: **31 e2e tests**, **264 unit/integration tests**.

## A. Access and authentication

- [x] A1 Health endpoint and login page load; no console/page errors.
- [x] A2 Login with a known email: code arrives via Mailpit, correct code lands on `/w`.
- [x] A3 Unknown email gets the same generic response and sends no email.
- [x] A4 Wrong code shows a specific error and creates no session; cooldown/rate limits covered in `tests/auth/codes.test.ts`.
- [~] A5 Session list shows the current session; revoke is covered in unit tests, manual visual check pending.
- [x] A6 2FA setup/confirm/recovery/replay covered in `tests/auth/totp.test.ts`; admin 2FA verified in `tests/admin/admin.test.ts` and the e2e admin sign-in helper.

## B. Shell, navigation and shortcuts

- [x] B1 Rail/sidebar links and active states; routes visited in `browser-scenarios`.
- [x] B2 Breadcrumbs show workspace/project/page/sprint/space context.
- [x] B3 `⌘K` palette opens, searches and closes with `Esc`.
- [x] B4 `C`, `/`, `G B`/`G I`/`G W`, `?`, `E`, `Esc` behaviour.
- [x] B5 Phone viewport (390px) checked by the issue-UI spec.
- [~] B6 System pages exist; visual review of `/no-access`, `/maintenance`, `/500` is in `UI_CHECKLIST.md`.

## C. Issues

- [x] C1 Create via shortcut/top bar; toast key correct; issue opens with right fields.
- [x] C2 Draft survives `Esc` and reload; staged paste/drop files attach on create.
- [x] C3 Description type/format, paste image, save, reload; no generic "Invalid input".
- [~] C4 Stale-save conflict covered in unit tests; manual browser check pending.
- [x] C5 Status change persists after reload.
- [x] C6 Upload via picker, drop once on box/elsewhere, preview and delete.
- [x] C7 Comment post, reply, mention, reaction and file attachment covered in e2e/unit.
- [~] C8 Link issues and watch/unwatch are covered in unit tests; manual browser check pending.

## D. Board, list, backlog and sprints

- [x] D1 Board columns and counts render.
- [~] D2 Quick filters covered by unit tests; manual interaction check pending.
- [~] D3 Sort/group/columns/saved filters covered by unit tests and a browser pass.
- [~] D4 Backlog drag reorder/move covered by sprint service tests; manual drag check pending.
- [x] D5 Sprint create/start/complete and second-active refusal covered by `sprint-cycle`.
- [x] D6 Completion rollover, history and report/burndown covered by `sprint-cycle`.

## E. Wiki

- [x] E1 Wiki home and space overview render real spaces/pages.
- [x] E2 Page edit → publish → reload keeps the edit.
- [~] E3 Inline comments and issue chips covered by unit tests; manual pass pending.
- [~] E4 "Mentioned in" backlinks covered by unit tests; manual pass pending.
- [~] E5 Space settings/templates manual review pending.

## F. Search, notifications and settings

- [x] F1 Search FTS, exact-key redirect, filters, tabs and empty state.
- [x] F2 Palette access filtering covered by `roles.spec.ts`.
- [~] F3 Bell/inbox interactions covered by unit tests; manual visual pass pending.
- [~] F4 Profile/security pages visited; 2FA/sessions covered in unit tests.
- [x] F5 Owner/member settings behaviour covered by `roles.spec.ts`.

## G. System admin and marketing

- [x] G1 Admin without membership can sign in (2FA), list/open every workspace and see `/admin`.
- [x] G2 All five admin sections open; user deactivate/reactivate, workspace archive/restore, announcement publish.
- [x] G3 Member cannot open `/admin`; outsider cannot see another workspace; wiki space denial covered.
- [x] G4 Marketing page shows signed out, offers only Sign in, redirects signed-in users; anchors stay on page.

## H. Cross-cutting observability

- [x] H1 All visited routes return expected status with no uncaught client errors.
- [x] H2 No failed API/server-action requests during the scenarios above (expected 404s noted).
- [x] H3 Repeated actions do not create duplicate uploads/rows (double-drop and sprint concurrency covered).

## I. Installable app (PWA)

Check against a production build (`pnpm build && pnpm start`) served over HTTPS or `localhost`; the service worker is disabled in `pnpm dev`.

- [ ] I1 `/manifest.webmanifest` returns the app name and three icons; DevTools → Application → Manifest shows no errors.
- [ ] I2 `/sw.js` is served with `Cache-Control: no-cache` and registers; the worker reaches "activated and running".
- [ ] I3 With the network switched to Offline, reloading a page shows the "You're offline" page and no workspace content; **Try again** reloads once back online.
- [ ] I4 After signing out, no page, API response or workspace data appears in Cache Storage (only `/_next/static/*` files and the offline page).
- [ ] I5 The browser offers to install the app; the installed app opens signed in or at the sign-in page, as in the browser.
- [ ] I6 A release image's `sw.js` shows the release tag in `const VERSION`, not `__APP_VERSION__`.

## Findings

| #   | Scenario         | Symptom                                                     | Fix                                          | Re-check                             |
| --- | ---------------- | ----------------------------------------------------------- | -------------------------------------------- | ------------------------------------ |
| 1   | Sprint report    | Non-UUID id caused a 500; screenshot route used stale `s12` | Validate id with `z.uuid()`; use seeded UUID | 404 for bad id, 200 for real report  |
| 2   | Shortcuts dialog | Duplicate React key "Search or jump to"                     | Key rows by label + keys                     | Warning gone in browser run          |
| 3   | Sprint picker    | Options rendered outside viewport with many sprints         | Cap options at 16rem with scroll             | Sprint-cycle spec passes             |
| 4   | E2E fixtures     | Rate limits made repeated runs flaky                        | Old fixture codes + unique sign-in IP        | Full suite passes                    |
| 5   | Admin 2FA        | Magic-link sign-in skipped the admin 2FA gate               | Call `assertAdminTotpReady()` in both paths  | Covered by unit tests and doc update |
| 6   | Admin UI patch   | "Search" selector matched both shell and page buttons       | Scope selector to `main`                     | 31/31 e2e pass                       |
