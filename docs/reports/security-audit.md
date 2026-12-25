# Security and permission audit

> **Development-phase data policy:** **No database backfill is required.** The product is still in the development phase: schema and terminology changes are applied destructively with fresh migrations and seed, and no data migration from old names, dual-write period or backwards-compatibility aliases are provided. Any older development database should be dropped and re-migrated rather than upgraded in place.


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
| S4 | Medium | Any project member can archive others' tickets through triage decline | Reproduced |
| S5 | Medium | With the default `TRUST_PROXY=0`, all clients share one sign-in rate limit | Code reading |
| S6 | Low | Some checks skip the project | Code reading |
| S7 | Low | Titles stay visible after access is removed | Code reading |
| S8 | Low | Vulnerable production dependencies | `pnpm audit --prod` |

## Security findings

**Status (re-audited 25 December 2026, HEAD `96582591`):** Fixed with no regressions: S1, F1, S2, S3 (grant/token/inbound-endpoint cleanup), S4, S5, S6, S7, S8, P1, P2, A1, A2, F2, F3, F5, N1–N6. Removed with demo mode: F4. **One Medium finding remains open (S3 residual: outbound webhook subscriptions created by departed members — `db/migrations/0042_security_followups.sql:7-47`, `lib/webhooks/emit.ts:40-45`, `lib/webhooks/deliver.ts:73-80`).** Automation rules created by departed members are disabled at execution by `lib/automations/actor.ts:26-42,56-83`. Thirteen Low items remain: N7, F6–F12, A3–A7. Product decisions P3–P11 are outside the security findings (P6's "triage already allows it" rationale is stale — triage now requires `ticket:delete`).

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

`ticket:delete` is limited to the owner, a project lead or the reporter. `declineTriage` (`lib/tickets/triage.ts`) sets `deletedAt` after checking only `ticket:edit`. A plain member archived an owner's ticket this way. It applies to tickets waiting in triage.

**Fix:** either require `ticket:delete` to decline, or decide that any member may triage and document it (see P6).

### S5. Shared rate-limit bucket (Medium)

`clientIp` (`lib/auth/http.ts`) returns `0.0.0.0` for everyone when `TRUST_PROXY` is off, which is the Compose default. Per-IP limits on sign-in, code verification and invite acceptance then become installation-wide limits. A few dozen requests from one person can block others from signing in for the window.

**Fix:** document that a reverse proxy with `TRUST_PROXY=1` is required in production, and skip or greatly raise the per-IP limit when the IP is unknown, keeping the per-email limits.

### S6. Checks without the project (Low)

`assertCan` applies viewer and restricted-project rules only when given `projectId`.

- `assistTicketDescriptionAction` (`app/actions/ai.ts`): a project viewer can use AI drafting.
- `linkToComment` (`lib/attachments/link.ts`) and attachment removal (`lib/attachments/download.ts`): a person removed from a restricted project can still act on their own comment or file.
- `listBlocksBetween` (`lib/tickets/reschedule.ts`): does not filter restricted projects (ids only).

**Fix:** pass `projectId`. Consider making it required for `ticket:*`, `comment:*` and `attachment:*` at type level.

### S7. Titles after access is removed (Low)

The notification list and emails join the **current** ticket or page title without an access check (`lib/notifications/service.ts`, `email-details.ts`). Someone removed from a project can see later renames in old notifications.

**Fix:** filter by current access when reading, or show the key only.

### S8. Dependencies (Low)

`pnpm audit --prod`: 11 advisories (9 moderate, 2 low).

| Package | Ticket | Fixed in |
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
| P6 | Only reporter, lead or owner can archive an ticket | Duplicates and stale tickets pile up when the reporter is away; triage already allows it (S4) | Let project members archive, since it is reversible; keep the audit event |
| P7 | Removing someone from one workspace signs them out everywhere | Disrupts their work in other workspaces | Keep sessions: membership is already re-checked per request |
| P8 | Day plan team view shows titles resolved with the item owner's access | Members can read titles from restricted projects and pages | Mask titles the viewer cannot open |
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

---

## Deep verification update (2026-12-24, HEAD `6ce2ca93`)

Every finding was re-checked against the current tree with exact code locations, plus three additional read-only sweeps (auth/token lifecycle, tenant authorization, infrastructure/dependencies). No application code was changed.

### Corrections to the original findings

- **S1 (Critical) — confirmed and broader.** `lib/workspaces/invites.ts:21-24,68,74,108,141` creates and returns raw tokens in `SentInvite` (`lib/workspaces/types.ts:24`); `app/actions/invites.ts:43,58` returns them to the browser (the comment at `:40` is wrong); `app/api/auth/invite/route.ts:11-26` + `lib/auth/invites.ts:63-74,133-137` sign the token holder in as the existing user. Additional nuances: owner-role invites are allowed (`lib/workspaces/schemas.ts:6,47-51`); `app/api/auth/invite/route.ts:23` and `lib/auth/http.ts:52-59` echo `mfaPending` and distinct error messages, letting an attacker profile a victim (2FA, active/deactivated, admin, membership); `resendInvite` (`lib/workspaces/invites.ts:97-113`) ignores `expiresAt`/`revokedAt` and clears `revokedAt`, bypassing the 20/day limit; `sendInvite()` (`app/actions/invites.ts:20-30`) ignores `sendInviteEmail`'s boolean, so once the token is withheld a mail failure silently leaves an unusable invite. All other secret lifecycles (setup tokens, login codes, magic links, TOTP/recovery, API and feed tokens, sessions, OIDC state/nonce, job secrets) were mapped and show **no other leak to action/API responses**; `lib/logger.ts:6-36` and `cli.js:13` redact secret paths.
- **S2 — confirmed, two more paths.** `lib/projects/members.ts:168-174` skips the last-lead guard when no rows remain, and `lib/permissions/can.ts:214-223` treats zero `project_members` rows as unrestricted. Also reachable via user-deletion cascade (`db/schema/projects.ts:302-304`) and `applyRolePreset("open")` (`lib/projects/presets.ts:32,41-53`).
- **S3 — confirmed, wider residual set.** `removeMember`/`leaveWorkspace` (`lib/workspaces/service.ts:243-266`) delete only `memberships`, leaving `project_members`, `space_members`, `page_permissions`, `ticketWatchers`, `pageWatchers`, `spaceWatchers`, `stars`, `api_tokens`, `integrationEndpoints.createdBy`, `webhookSubscriptions.createdBy`, `automationRules.actorId`, and `tickets.assignee_id`; re-inviting restores old grants and tokens.
- **S4 — confirmed, two paths.** `declineTriage` (`lib/tickets/triage.ts:53-62`) and `mergeTriageDuplicate` (`:64-82`) both check only `ticket:edit` before setting `deletedAt`.
- **S6 — confirmed with nuances.** `assistTicketDescriptionAction` (`app/actions/ai.ts:102-104`) does check `ticket:view` with `projectId` via `getByKey`, so non-listed users get 404; the real bypass is listed **project viewers** passing `ticket:edit` without `projectId` (`lib/permissions/can.ts:239-257`). `linkToComment` (`lib/attachments/link.ts:27,63`) and removal (`lib/attachments/download.ts:68,112-116`) concern the caller's own comment/upload but can delete S3 bytes after removal from a restricted project; `listBlocksBetween` (`lib/tickets/reschedule.ts:40-57`) leaks only ticket UUID pairs.
- **S7 — partially inaccurate / stale.** In-app **ticket** notifications are already filtered for restricted projects (`lib/notifications/service.ts:76-81,156-160,177-181`), and digest/catch-up emails re-check via `filterViewableByUser` (`lib/notifications/digest.ts:129`, `lib/notifications/bus.ts:325`). The live leak is **wiki page notifications** (no space/page ACL filter in `lib/notifications/service.ts:74-136`, exposing `pages.title` at `:114,125` and `payload.excerpt` at `:54`), immediate email (`bus.ts:251-257`) on revocation races, rows with no `ticketId`/`pageId` (`bus.ts:143-145`), and `listMyDrafts` (`lib/wiki/read-model.ts:256-282`).
- **P1 — confirmed (functional bug).** `app/actions/projects.ts:147,159` omit `projectId`, so listed project leads pass `getScoped` but always fail the second `assertCan` (`lib/permissions/can.ts:260`); no privilege escalation.

### Additional auth and session findings

| # | Severity | Finding & evidence |
|---|---|---|
| F1 | **High (with S1)** | MFA brute-force: `totp:${sessionId}` 5/5min (`lib/auth/totp.ts:99`), `2fa:recovery:${session.id}` 10/15min (`app/api/auth/recovery-code/route.ts:15`), other `2fa-*` per `session.id`; `/api/auth/2fa/verify` has no IP/user limit; every accepted invite mints a fresh session id (`lib/auth/invites.ts:134-135`). Fix: key all MFA limits on `userId`, add IP/user guard, fix S1. |
| F2 | Medium | `loadSessionByToken` (`lib/auth/session.ts:56-72`) ignores `deactivatedAt`; `ctx.ts:26-34` keeps `systemRole: "admin"` for deactivated accounts; `setUserActive` (`lib/admin/service.ts:63-77`) updates + revokes non-transactionally, so a concurrent sign-in can leave a live admin session. Fix: join `users`, force deactivated Ctx off, transact deactivation. |
| F3 | Medium | Shared `0.0.0.0` bucket extends beyond sign-in to `/api/auth/resend`, `/api/auth/invite`, OIDC login/callback and `webhook-ip:${provider}:${ip}` (`app/api/integrations/[provider]/route.ts:109`). Fix: skip/raise per-IP limits when unknown; keep per-email/per-token. |
| F5 | Medium | `resendInvite` (`lib/workspaces/invites.ts:106-113`) resurrects expired/revoked invites without a new `invite()`; `claimingSetup` (`lib/auth/invites.ts:86-99`) lets an owner-role invite rename a pre-created owner account with no sessions. |
| F6–F10 | Low | Bearer tokens in URL paths (`Referrer-Policy: strict-origin-when-cross-origin`, `proxy.ts:69`); pending-MFA page leaks workspace slug/admin status (`app/login/2fa/page.tsx:13-25`); no server-side self-deactivation or last-admin guard in `setUserActive` (UI-only at `app/admin/users/admin-users-client.tsx:197`); enabling 2FA does not rotate the current session (`lib/auth/totp.ts:93`, `app/api/auth/2fa/confirm/route.ts:20`); 2FA service functions omit `deactivatedAt` (`lib/auth/totp.ts:109-149`). |
| F11–F12 | Low | System-admin 2FA optional (`docs/decisions.md:60`, `lib/auth/codes.ts:154,176`); API and calendar feed tokens have no expiry (`db/schema/api.ts:13-33`, `lib/feeds/service.ts:28-36`). |

### Additional authorization / data-leak findings

| # | Severity | Finding & evidence |
|---|---|---|
| N1 | Medium | Restricted-project ticket titles leak through meeting action items: `lib/meetings/read.ts:120-141,169-178` selects `I.title`/`I.number`/`IP.key` with no project check; meetings are visible to all workspace members (`lib/meetings/access.ts:23-33`). |
| N2 | Medium | Restricted ticket title oracle: `linkTicketToPageAction` (`app/actions/wiki-pages.ts:259-267` → `lib/wiki/pages.ts:450-456,476-478`) selects `tickets.title` by key without `assertCan(ctx, "ticket:view", ...)`, then publishes a chip. |
| N3 | Medium-Low | `recentProjectDocs` (`lib/projects/docs.ts:82-108`) selects page titles without page-level ACL (`inheritSpaceAccess`, `page_permissions`), unlike `recentPages` (`lib/wiki/read-model.ts:204-253`). |
| N4 | Low | `lib/wiki/paths.ts:9-35` loads ancestor titles with no workspace/ACL check, surfaced in search breadcrumbs (`lib/search/service.ts:417,457`). |
| N5 | Low | `lib/wiki/spaces.ts:33-71` and `app/w/[ws]/wiki/[space]/settings/page.tsx` expose `space.members` and all archived page titles to any space viewer. |
| N6 | Medium-Low | `lib/integrations/endpoints.ts:135-141` returns inbound webhook endpoints with no active-user/membership/non-archived check; removed/deactivated owners' endpoints keep writing dev-link events (`app/api/integrations/[provider]/route.ts:115-129`, `lib/devlinks/service.ts:75-141`). |
| N7 | Low | Stale watchers after project removal produce SSE pings and hidden notification rows (`lib/workspaces/service.ts:253-266`, `lib/comments/mutations.ts:132-140`, `app/api/notifications/stream/route.ts:36-38`); if S2 opens the project, historical titles reappear. |

Documented product decisions still present: P8 (`lib/day-plan/day.ts:36-45`), P9 (`lib/permissions/can.ts:125-128`), P10 (`lib/wiki/drafts.ts:275-298`), P11 (`lib/feedback/access.ts:4-15`). Core two-plane guard holds (`lib/permissions/ctx.ts:40-48`, `db/migrations/0037_admin_no_memberships.sql:30,47`); all `app/api/jobs/*` use `authorizedJob` (`lib/jobs/authorize.ts:14-18`); `/api/v1/**` uses `requireApi` + token-scoped `Ctx`.

### Infrastructure, outbound requests and dependencies

- **S8 (current `pnpm audit --prod`): 11 advisories, 9 moderate, 2 low.** 9 `mermaid` 11.12.0 advisories (`>=11.16.1`, and `pnpm-lock.yaml:4166,5729` already resolves `11.17.2` for Excalidraw), `katex` 0.16.47 (`>=0.18.2`, needs override), `cron-parser` 4.9.0 via pg-boss (`>=5.10.1`, needs bump/override). `components/wiki/editor/code-blocks.ts:16,33` uses `securityLevel: "strict"` (not `"sandbox"`) with `innerHTML`, and `proxy.ts:35` allows `'unsafe-inline'` scripts, so upgrading Mermaid is the priority.
- **A1 (Compose override, ties into S5):** `docker/docker-compose.yml:15-17` sets `TRUST_PROXY: "${TRUST_PROXY:-0}"` in `environment:`, which overrides `env_file` (`../.env.production:21` has `TRUST_PROXY=1`) unless `--env-file` is passed. `scripts/stack.sh:70` passes it, but the manual commands in `.claude/skills/deploy-selfhost/SKILL.md:62-63` do not, silently re-enabling S5 on a real deployment. Fix: remove line 17 or require `--env-file` everywhere. **Current live deployment** uses `--env-file .env.production` with `TRUST_PROXY=1` (Cloudflare Tunnel overwrites `X-Forwarded-For`; port 4000 bound to loopback), so it is not hitting S5 today.
- **A2 (Medium, SSRF policy bypass):** `classifyAddress()` in `lib/ai/url-policy.ts:69-85` does not handle IPv4-compatible `::a.b.c.d`, `::ffff:0:a.b.c.d` or 6to4 `2002::/16`; these classify as `"public"`. This is the shared guard for link embeds (`lib/editor/link-embed.ts:50-61`), webhooks (`lib/webhooks/url-guard.ts:31-46`) and AI base URLs (`lib/ai/client.ts:127-130`). Kernel-dependent reachability; fix by extending `embeddedIpv4()` and adding matrix tests.
- **A3–A7 (Low):** unthrottled public `/api/health` runs S3 `ListBuckets` with root credentials + two DB queries (`app/api/health/route.ts:34-54`); virus scanning defaults off (`lib/attachments/virus-scan.ts:18-25`, ClamAV behind `security` profile); CSV formula guard misses leading whitespace (`lib/export/csv.ts:8-11`, fix `/^[\s\p{Cc}]*[=+\-@]/u`); compose/Dockerfile lack `cap_drop: ALL`, `no-new-privileges`, `read_only`; Mermaid strict mode + inline-script CSP amplify S8.
- **Sound:** `ALLOW_MOCK_API=0` in production (`lib/env.ts:40-43`, `app/api/mock/[...path]/route.ts:32`), `/api/jobs/*` bearer auth, webhook/AI/link-embed DNS pinning and address checks, origin guards, CSP/HSTS headers, upload size/MIME/key-ownership checks, 600s/300s presigned URLs, non-root container user.

### This installation's exposure

`agile_prod` was recreated fresh before these audits: **1 pending invite** — the email-only owner setup invite for `mass@jhor.express` (created via `/admin/workspaces`, not `inviteMembersAction`), **0 accepted invites**, and only `admin:promote` + `workspace:create` in `admin_audit`. No known S1 token exposure.

### Revised order

1. S1 + F1 + revoke pending invites from older deployments.
2. P1, S4 (both paths), A1, F4.
3. S2 with P2, then S3 and N6/N7.
4. S8 (upgrade Mermaid first), F2, F3, A2, S5, S6, S7, N1–N5.
5. Decide on P3–P11 and the remaining low-severity items.

---

## Follow-up fixes (2026-12-25)

Fixed in code: N1–N6, F2, F3, F5, A2, S5, S6, S7.

- **S5 / F3:** per-address limits are skipped when the address is unknown; invite acceptance also has a per-token limit. This includes the pre-verification webhook limit, so production should run behind a proxy with `TRUST_PROXY=1`.
- **F5:** `invites.setup` (migration `0042`) marks system-issued setup invites; only those can claim a pre-created account. Revoked and expired invites cannot be resent.
- **N6:** inbound endpoints work only while their creator is an active member of an unarchived workspace. Leaving disables them; rotating the secret hands one to the person rotating.
- **Still open (re-audit 25 December 2026):** S3 residual (outbound `webhook_subscriptions` created by departed members are not removed by `revoke_workspace_access`; `lib/webhooks/emit.ts:40-45` still delivers to them), N7 (`lib/projects/members.ts:179-186`, `lib/wiki/page-acl.ts:56-58` do not clean watchers on project/page ACL revocation), F6–F12, A3–A7, and product decisions P3–P11. F4 was removed with demo mode; automation rules from departed members are blocked at runtime by `lib/automations/actor.ts`.

