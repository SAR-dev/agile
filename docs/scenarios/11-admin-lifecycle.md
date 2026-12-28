# 11 — Operator onboarding and admin controls

**Duration:** ~5 minutes · **Type:** Installation & administration life cycle · **Roles:** system admin, workspace owner

## The story

An operator bootstraps the installation, invites the first workspace owner, tunes quotas and upload policies, publishes an announcement, audits privileged actions, and deactivates a departing user without losing their history.

## Before you record

1. Use a fresh database. A membership-less user must exist first (there is no bootstrap that creates a bare user): create the account by hand, then run `cli.js promote-admin --email admin@...` (it refuses unknown emails and workspace members).
2. Record at 1280px or more; hide real addresses and secrets.

## Scene 1: First workspace (0:00–1:00)

**Screen:** `/admin/workspaces` → Create workspace; invite email in Mailpit.

**Do**
1. As system admin, create a workspace with an owner invite; show the response says `emailed` and contains no setup link.
2. Show the invite email in Mailpit (local catcher).
3. Accept the invite as the new owner via the emailed link — acceptance signs you in directly (the **Join workspace** button lands in `/w`). An email code is only needed after signing out, or when accepting as an existing account.

**Say:** "The system admin installs the instance but never holds workspace membership. The first workspace is created with an emailed owner setup link that never appears in an API response."

## Scene 2: Members and branding (1:00–2:00)

**Screen:** Workspace settings → Members; `.env.production` note.

**Do**
1. Invite two members (**Send invitations**), resend one from Workspace settings → Invites, and — after one accepts — change their role to **Owner** in Members.
2. Show `APP_NAME` / `APP_PRIMARY_COLOR` changing the public navbar and buttons without a rebuild.

**Say:** "Membership is invitation-only; role changes are recorded, and instance branding comes from runtime environment so one image serves every operator."

## Scene 3: Quotas, images and virus scanning (2:00–3:00)

**Screen:** `/admin/workspaces`; `/admin/settings/images`; `/admin/settings/virus-scan`.

**Do**
1. Override the `demo` workspace's attachment quota and show it enforced on upload.
2. Enable a per-context image policy (e.g. ticket images to WebP) and show the fail-closed virus scan toggle.
3. Upload an oversized/disallowed file and show the refusal; upload a valid image and show the final size counted against quota.

**Say:** "Uploads are validated before and after presign, scanned with ClamAV, and optionally re-encoded per context before the final size is charged to the quota."

## Scene 4: Announcement and audit (3:00–4:00)

**Screen:** `/admin/announcements`; `/admin/audit`; app shell.

**Do**
1. Publish a `maintenance` announcement: set **Show from** = Pick a time (future start), **Show until** = 1 day, then show one non-dismissable `role="status"` strip across the app only once the start time arrives (and arrows if several are live).
2. Take the banner down with **Take down** (or let its end time pass and refresh).
3. Open **Audit** and show readable labels for quota and image-policy changes with actor and time. (Ordinary workspace role changes are not system-audit events — use `/admin/workspaces` → **Set owner** to show the "Made a user a workspace owner" label.)

**Say:** "Announcements are instance-wide and time-windowed; privileged actions are audit-logged with readable labels rather than raw codes."

## Scene 5: Health and deactivation (4:00–5:00)

**Screen:** `/admin/health`; `/admin/users`.

**Do**
1. Show DB latency, storage reachability, jobs and record counts; point at `/api/health` as the uptime target.
2. Deactivate a member; show their active sessions and API tokens are revoked immediately while their authored tickets, comments and activity keep their name.
3. Reactivate them and show a fresh sign-in works — but note revoked sessions and API tokens stay revoked; mint a new token if needed.

**Say:** "Users are deactivated, never deleted: history stays intact, but sessions and tokens die on the next request."

## Expected results

- Admin has no membership; owner setup link goes only to email.
- Quota override and image/virus policies take effect on uploads.
- Announcement appears app-wide and ends on schedule/expiry; audit lists system-plane privileged actions (workspace role changes are not audited there).
- Deactivation revokes sessions/tokens immediately; content and attribution survive; reactivation allows a fresh sign-in, but old sessions/tokens stay revoked.

## Feature combinations exercised

System-admin / tenant plane separation · CLI bootstrap · invites · memberships & roles · runtime branding · quota overrides · per-context image policies · ClamAV fail-closed scan · announcements · audit log · health checks · deactivation & reactivation.

## Known errors / corrections (QA 2026-12-28)

- Both admin bugs (no announcement start-time picker, missing `settings:virus-scan` audit label) were **fixed** on 2026-12-28: **Show from** supports scheduling a future start, and `/admin/audit` now displays "Changed virus scanning settings".
- Reactivation only clears `deactivated_at`: previously revoked sessions and API tokens stay revoked (users must sign in afresh and mint new tokens). Ordinary workspace role changes are also not written to the system audit log — only system-plane actions (including **Set owner**) are.
