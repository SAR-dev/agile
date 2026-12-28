# 17 — Restricted wiki, mentions and two-factor login

**Duration:** ~6 minutes · **Type:** Access control & secure sign-in life cycle · **Roles:** workspace owner, viewer, member

## The story

A workspace owner locks down a wiki space and one page inside it, tests what a viewer can and cannot see, mentions a teammate in an allowed place to trigger an in-app notification, and protects their own account with TOTP two-factor and single-use recovery codes.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, space `DOCS`.
2. Have three browser contexts ready: `owner@example.test`, `viewer@example.test`, `member@example.test`.
3. Have a TOTP authenticator (or the app's test TOTP secret helper) available for the owner.

## Scene 1: Space ACL (0:00–1:30)

**Screen:** `DOCS` → Space settings → Access.

**Do**
1. Show the default access level and set it to **View** (read-only for workspace members), then give `Demo Member` **Edit** explicitly.
2. Create a child page `Payroll policy` under Welcome and publish it.
3. Switch to `viewer@example.test`: show they can read the page but have no Edit/Publish controls in the action menu.

**Say:** "Space rules set the baseline; individual people get elevated access when they need to write, while viewers stay read-only."

## Scene 2: Page-level restriction (1:30–3:00)

**Screen:** `Payroll policy` → More page actions → **Restrict access**.

**Do**
1. Turn off **Inherit space access**, grant `Demo Owner` **Edit** and everyone else **None**, and save.
2. Switch to `member@example.test` (who has Edit on `DOCS`): show the restricted page is hidden from the tree, search and direct URL.
3. Switch back to `owner@example.test`: show the page is still readable and editable, and its restriction badge is visible.

**Say:** "A page can be tighter than its space: a page-level restriction hides it from the tree, search and even direct URLs for everyone except the people listed."

## Scene 3: Mentions and notifications (3:00–4:15)

**Screen:** An accessible page's comments, then `member@example.test`'s bell.

**Do**
1. As owner, comment on `Welcome`: `@member@example.test please review the onboarding checklist`.
2. Switch to `member@example.test`: show the mention notification in the bell and inbox, with a link straight to the page/comment.
3. Try to mention someone inside the restricted `Payroll policy` page as `member@example.test`: show the page cannot be opened at all, so no mention can be created there.

**Say:** "Mentions only happen where the writer can speak; the notification respects the same page access rules as the content itself."

## Scene 4: Enable two-factor (4:15–5:30)

**Screen:** Account → Security → **Enable two-factor**; sign out and sign back in.

**Do**
1. Show the QR/manual secret, verify a 6-digit TOTP code, and save the one-time **Recovery codes** list.
2. Sign out and request a fresh email code for `owner@example.test`; show the **Two-factor authentication** step asking for a TOTP code, and complete sign-in.
3. Sign out again and choose **Use a recovery code**; enter one code and show `Recovery code accepted`, then confirm that code is rejected on a later attempt.

**Say:** "Two-factor adds a second proof at sign-in, and single-use recovery codes keep the account recoverable without weakening it."

## Scene 5: Reset and audit (5:30–6:00)

**Screen:** `/admin/users` as `admin@example.test`.

**Do**
1. As system admin, open `Demo Owner` and click **Reset 2FA**; confirm.
2. Sign in as `owner@example.test` with only the email code, and show `/admin/audit` displays `Reset two-factor for Demo Owner`.

**Say:** "An operator can reset lost two-factor without deleting the account, and the action is recorded in the system audit log."

## Expected results

- Space default access and per-member overrides behave as configured; viewers cannot edit.
- Page-level restriction hides the page from tree, search and direct URL for unlisted users (even with space Edit).
- Mentions in accessible pages create notifications; restricted pages remain unreachable.
- TOTP verification, single-use recovery codes, admin 2FA reset and audit label all work.

## Feature combinations exercised

Wiki space ACLs · page-level restrictions · search ACL filtering · mentions & notifications · TOTP 2FA · recovery codes · admin 2FA reset · audit log.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see [14](14-full-scenario-qa-run.md) for the execution log.
