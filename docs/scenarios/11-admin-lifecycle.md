# 11 — Operator onboarding and admin controls

**Duration:** ~5 minutes · **Type:** Installation & administration life cycle · **Roles:** system admin, workspace owner

## The story

An operator bootstraps the installation, invites the first workspace owner, tunes quotas and upload policies, publishes an announcement, audits privileged actions, and deactivates a departing user without losing their history.

## Before you record

1. Use a fresh database with only the system admin account (`cli.js promote-admin --email admin@...`) and no workspaces.
2. Record at 1280px or more; hide real addresses and secrets.

## Scene 1: First workspace (0:00–1:00)

**Screen:** `/admin/workspaces` → Create workspace; invite email in Mailpit.

**Do**
1. As system admin, create a workspace with an owner invite; show the response says `emailed` and contains no setup link.
2. Show the invite email in Mailpit (local catcher).
3. Accept the invite as the new owner and sign in with an email code.

**Say:** "The system admin installs the instance but never holds workspace membership. The first workspace is created with an emailed owner setup link that never appears in an API response."

## Scene 2: Members and branding (1:00–2:00)

**Screen:** Workspace settings → Members; `.env.production` note.

**Do**
1. Invite two members, resend one setup email, and promote one to workspace owner.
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
1. Publish a `maintenance` announcement with a start/end window; show one non-dismissable `role="status"` strip across the app, switched with arrows if several are live.
2. Deactivate the banner by ending it.
3. Open **Audit** and show readable labels for the role change, quota change and policy update with actor and time.

**Say:** "Announcements are instance-wide and time-windowed; privileged actions are audit-logged with readable labels rather than raw codes."

## Scene 5: Health and deactivation (4:00–5:00)

**Screen:** `/admin/health`; `/admin/users`.

**Do**
1. Show DB latency, storage reachability, jobs and record counts; point at `/api/health` as the uptime target.
2. Deactivate a member; show their active sessions and API tokens are revoked immediately while their authored tickets, comments and activity keep their name.
3. Reactivate them and show access is restored without recreating the account.

**Say:** "Users are deactivated, never deleted: history stays intact, but sessions and tokens die on the next request."

## Expected results

- Admin has no membership; owner setup link goes only to email.
- Quota override and image/virus policies take effect on uploads.
- Announcement appears app-wide and ends on schedule; audit lists privileged actions.
- Deactivation revokes sessions/tokens immediately; content and attribution survive; reactivation restores access.

## Feature combinations exercised

System-admin / tenant plane separation · CLI bootstrap · invites · memberships & roles · runtime branding · quota overrides · per-context image policies · ClamAV fail-closed scan · announcements · audit log · health checks · deactivation & reactivation.
