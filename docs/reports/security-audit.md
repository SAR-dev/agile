# Security and permission audit

Date: 2026-12-24. Branch: `develop` (commit 680738ed).
Scope: server actions, API routes, permission core, sign-in and invites, sessions, tokens, files, outbound requests, production dependencies.
No application code was changed for this audit.

**Evidence labels:** *Reproduced* = a temporary vitest run against a throwaway PostgreSQL 16 showed the behaviour (the test was deleted afterwards). *Code reading* = found in the source, not executed.

## Summary

| # | Severity | Finding | Evidence |
|---|----------|---------|----------|
| S1 | **Critical** | A workspace owner can sign in as another tenant's user | Reproduced |
| S2 | Medium | Removing the last listed person opens a restricted project to everyone | Reproduced |
| S3 | Medium | Old access comes back when a removed member is re-invited | Reproduced (project role) |
| S4 | Medium | Any project member can archive others' issues through triage decline | Reproduced |
| S5 | Medium | With the default `TRUST_PROXY=0`, all clients share one sign-in rate limit | Code reading |
| S6 | Low | Some checks skip the project | Code reading |
| S7 | Low | Titles stay visible after access is removed | Code reading |
| S8 | Low | Vulnerable production dependencies | `pnpm audit --prod` |

## Security findings

### S1. Account takeover through workspace invites (Critical)

`inviteMembersAction` and `resendInviteAction` (`app/actions/invites.ts`) return `SentInvite`, which contains the raw invite token, to the browser. `acceptInvite` (`lib/auth/invites.ts`) signs the token holder in as the **existing** user with the invited email.

So a workspace owner can:

1. invite `victim@example.com`,
2. read the token from the action response (the victim's inbox is not needed),
3. `POST /api/auth/invite` with `{ token, name }`,
4. hold a session as the victim, including every other workspace the victim belongs to.

The reproduction did exactly this: the owner of workspace A ended with a session for the owner of workspace B.

Limits: deactivated users and system admins are refused, as are people already in the attacker's workspace. Accounts with 2FA get only a pending session. The victim receives the invite email, but only after it is too late to stop this.

**Fix (do both):**
- Never return the token from the service result to an action. Map to `{ id, email, role, expiresAt }`. The UI does not read the token, and `app/actions/admin.ts` already avoids returning setup tokens.
- For an email that already has an account, require that user to sign in before accepting. An invite link alone should only create new accounts. This also covers leaked or forwarded links.

After deploying, revoke pending invites (their tokens may have been seen) and check `invites.accepted_by` for existing users who joined unexpectedly.

### S2. Restricted project silently becomes open (Medium)

A project is restricted only while it has `project_members` rows. `setProjectMember` (`lib/projects/members.ts`) guards the last lead only when other rows remain, so removing the only row makes the project visible and editable to every workspace member. A lead can do this to themselves. User deletion cascades on these rows and would have the same effect.

**Fix:** store restriction as an explicit project setting. As a smaller step, refuse to remove the last row without a confirmed "open this project to everyone" action.

### S3. Access survives member removal (Medium)

`removeMember` (`lib/workspaces/service.ts`) deletes only the workspace membership. The `project_members` row stayed, and re-inviting the person restored their `lead` role. From the schema and code, `space_members`, `page_permissions` and API tokens are left in place too (not reproduced). Tokens are refused while the person is not a member.

**Fix:** in the same transaction, delete the user's project, space and page grants in that workspace and revoke their tokens for it. Apply the same to "leave workspace". Mind S2 when deleting project rows.

### S4. Triage decline bypasses the delete rule (Medium)

`issue:delete` is limited to the owner, a project lead or the reporter. `declineTriage` (`lib/issues/triage.ts`) sets `deletedAt` after checking only `issue:edit`. A plain member archived an owner's issue this way. It applies to issues waiting in triage.

**Fix:** either require `issue:delete` to decline, or decide that any member may triage and document it (see P6).

### S5. Shared rate-limit bucket (Medium)

`clientIp` (`lib/auth/http.ts`) returns `0.0.0.0` for everyone when `TRUST_PROXY` is off, which is the Compose default. Per-IP limits on sign-in, code verification and invite acceptance then become installation-wide limits. A few dozen requests from one person can block others from signing in for the window.

**Fix:** document that a reverse proxy with `TRUST_PROXY=1` is required in production, and skip or greatly raise the per-IP limit when the IP is unknown, keeping the per-email limits.

### S6. Checks without the project (Low)

`assertCan` applies viewer and restricted-project rules only when given `projectId`.

- `assistIssueDescriptionAction` (`app/actions/ai.ts`): a project viewer can use AI drafting.
- `linkToComment` (`lib/attachments/link.ts`) and attachment removal (`lib/attachments/download.ts`): a person removed from a restricted project can still act on their own comment or file.
- `listBlocksBetween` (`lib/issues/reschedule.ts`): does not filter restricted projects (ids only).

**Fix:** pass `projectId`. Consider making it required for `issue:*`, `comment:*` and `attachment:*` at type level.

### S7. Titles after access is removed (Low)

The notification list and emails join the **current** issue or page title without an access check (`lib/notifications/service.ts`, `email-details.ts`). Someone removed from a project can see later renames in old notifications.

**Fix:** filter by current access when reading, or show the key only.

### S8. Dependencies (Low)

`pnpm audit --prod`: 11 advisories (9 moderate, 2 low).

| Package | Issue | Fixed in |
|---------|-------|----------|
| mermaid (9 advisories) | HTML and CSS injection, prototype pollution, denial of service | >= 11.16.1 |
| katex (through excalidraw's mermaid) | prototype pollution | >= 0.18.2 |
| cron-parser (through pg-boss) | memory exhaustion | >= 5.10.1 |

Upgrade mermaid first, because it renders user content.

## Permissions that may be impractical

These are product decisions, not holes. Each has a suggested change.

| # | Current rule | Problem | Suggestion |
|---|--------------|---------|------------|
| P1 | Project leads see settings and archive controls, but `updateProjectSettingsAction` and `archiveProjectAction` check without `projectId`, so only owners pass (*reproduced* for settings) | Buttons that always fail. The service layer allows leads, so this looks like a bug | Pass `projectId` in both actions |
| P2 | Adding the first project member restricts the project | Adding one viewer locks out everyone else, with no clear warning | Explicit "restricted" switch (also fixes S2) |
| P3 | Viewers cannot comment | Reviewers and stakeholders usually need to give feedback | Allow viewers to comment, or add a "commenter" role |
| P4 | Only `owner` and `member` at workspace level; inviting, creating projects and spaces are owner-only | Teams must hand out full ownership, which also grants member removal and workspace settings | Add an `admin` role, or workspace settings for who may invite and create |
| P5 | Any member can start and complete sprints and manage labels | Easy to close a sprint by mistake, while other project settings are strict | Limit start and complete to leads, as an option per project |
| P6 | Only reporter, lead or owner can archive an issue | Duplicates and stale issues pile up when the reporter is away; triage already allows it (S4) | Let project members archive, since it is reversible; keep the audit event |
| P7 | Removing someone from one workspace signs them out everywhere | Disrupts their work in other workspaces | Keep sessions: membership is already re-checked per request |
| P8 | My Day team view shows titles resolved with the item owner's access | Members can read titles from restricted projects and pages | Mask titles the viewer cannot open |
| P9 | Meetings are visible and editable by all members, even when tagged to a restricted project | Sensitive meeting notes are not protected by the project restriction | Add a "private meeting" option, or warn when tagging |
| P10 | Page editors can read and publish other users' drafts, attributed to the draft author | Unfinished text can be published under someone's name | Require the author's consent, or restrict to space admins |
| P11 | The feedback board is shared across all workspaces | Users from different tenants see each other's names and posts | Scope per workspace, or label it clearly as installation-wide |

P7 to P11 rest on code reading. P8 and P9 are documented as intended in the code.

## What looked sound

Session token hashing and `__Host-` cookie, login code attempt limits, TOTP replay protection, origin checks on auth routes, outbound request address checks, HTML sanitizer allowlist, job endpoints failing closed, CSV formula guarding, non-root container user, and production refusing to start with default secrets. The existing invite and permission tests passed (87 tests).

## Not covered

- No testing against a running deployment or browser, so no header, XSS or CSRF probing.
- Not every page, read model and export route was reviewed.
- Infrastructure (network, TLS, backups, storage bucket policy) and Git history secrets.
- CSP allows inline scripts, a documented trade-off that leaves less protection if an XSS exists.

## Suggested order

1. S1, today.
2. P1 and S4 (small changes).
3. S2 with P2, then S3.
4. S5, S8, S6, S7.
5. Decide on P3 to P11.
