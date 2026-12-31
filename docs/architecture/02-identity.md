# 02 — Identity and sign-in

Agile has **no passwords and no public sign-up**. An account exists only because someone accepted a workspace invitation, an operator bootstrapped it with `cli.js create-workspace`, or a first OIDC sign-in provisioned a membership-less user. Sign-in proves control of an email address (or an OIDC identity) and optionally a second factor.

![Sign-in with an email code](../screenshots/02-sign-in.png)

## Identity tables

| Table (`db/schema/identity.ts`, `workspaces.ts`) | Role |
| --- | --- |
| `users` | `citext` email, display name, `system_role`, `deactivated_at`, `totp_enabled`, `totp_secret_enc`, `oidc_subject`, `last_login_at` |
| `user_settings` | Locale, theme, time zone, notification/digest preferences |
| `sessions` | `token_hash`, `user_agent`, `ip`, `last_seen_at`, `mfa_pending`, `expires_at`, `revoked_at` (30-day TTL) |
| `login_codes` | HMAC-hashed 6-digit codes and magic-link tokens, single-use, short-lived |
| `recovery_codes` | HMAC-hashed 10-character backup codes, single-use |
| `invites` | Email, workspace, role, `setup` flag, `token_hash`, `expires_at`, `revoked_at`, `accepted_at` |
| `rate_limits` | Atomic fixed-window counter shared by login, verification, TOTP, resend, session and invite limits |

## Cryptographic primitives

All helpers live in `lib/auth/crypto.ts`:

| Helper | Construction | Used for |
| --- | --- | --- |
| `newToken()` | 32 random bytes, base64url (256-bit) | Session cookies, invites, magic links |
| `sha256Hex()` | SHA-256 | Storing high-entropy tokens (sessions, invites, API tokens) |
| `codeHash(email, code)` | `HMAC-SHA256(AUTH_SECRET, "email:code")` | Binds a 6-digit code to the address it was sent to |
| `recoveryHash(userId, code)` | `HMAC-SHA256(AUTH_SECRET, "recovery:userId:code")` | Recovery codes, bound to the account |
| `safeEqualHex()` | `crypto.timingSafeEqual` | Constant-time hash comparison |
| `encryptSecret()` / `decryptSecret()` | AES-256-GCM keyed from `TOTP_ENC_KEY` | TOTP secrets (and, with `AI_ENC_KEY`, provider keys) |

Nothing raw is stored: the cookie holds a random token, the database holds only its SHA-256 hash; codes hold only HMACs.

## Invitation and account creation

```mermaid
sequenceDiagram
    autonumber
    actor O as Workspace owner / CLI
    participant I as lib/auth/invites.ts
    participant M as lib/auth/mail.ts
    actor N as Invitee
    participant A as app/api/auth/invite/*
    participant S as lib/auth/session.ts

    O->>I: invite(email, workspaceId, role)
    I->>I: newToken() → invites.token_hash = sha256(token)
    I->>M: email invite link /invite/:rawToken
    M-->>N: email (raw token never returned by an action)
    N->>A: GET /invite/:token
    A->>I: getPendingInvite(token)<br/>hash lookup, unused, unexpired, not revoked
    I-->>A: inviteStep() = join | confirm | signIn
    alt new email, or untouched setup owner account
        A-->>N: choose display name
        N->>A: accept invite
        A->>A: transaction: create user + membership<br/>+ user_settings, mark invite accepted
        A->>S: newSessionValues() creates session atomically
        S-->>N: __Host-session cookie
    else existing signed-in account (same email)
        A-->>N: confirm membership addition
    else existing account, signed out
        A-->>N: sign in first, then accept from /account/workspaces
    end
```

`inviteStep()` (`lib/auth/invites.ts`) is the guard that keeps an invite from becoming an account-takeover vector:

- **No account for the email** → `join` (create account + membership).
- **Account already signed in with that email** → `confirm` (add membership only).
- **Account exists but signed out** → `signIn`, *except* for a `setup` owner invite that pre-created an untouched account: no login, no 2FA, no OIDC subject, exactly one owner membership and no prior sessions, in which case `join` lets that owner claim it.

Removing a member revokes their grants, sessions and API tokens via `memberships_revoke_access` and the admin/invite services. System admins cannot be invited into workspaces (see [03 — Authorization](03-authorization.md)).

## Passwordless sign-in state machine

```mermaid
stateDiagram-v2
    [*] --> SignedOut
    SignedOut --> CodeRequested: POST /api/auth/login-code<br/>email + rate limits
    CodeRequested --> CodeVerified: POST /api/auth/verify-code<br/>codeHash(email, code), single use
    SignedOut --> MagicLinkSent: email /auth/magic/:token
    MagicLinkSent --> CodeVerified: GET /auth/magic/:token<br/>single-use check
    CodeVerified --> MfaPending: users.totp_enabled = true<br/>session.mfa_pending = true
    CodeVerified --> Authenticated: users.totp_enabled = false<br/>__Host-session HttpOnly; Secure; SameSite=Lax
    MfaPending --> Authenticated: POST /api/auth/2fa<br/>TOTP or single-use recovery code
    MfaPending --> SignedOut: session revoked / expired
    Authenticated --> SignedOut: POST /api/auth/logout<br/>or revocation / deactivation
    Authenticated --> MfaPending: /account/security enrolls TOTP
```

**Email code flow.** `/login` submits an email; `POST /api/auth/login-code` checks per-email, per-IP and global rate limits (`lib/auth/rate-limit.ts`), generates a 6-digit code, stores `codeHash(email, code)` with a short expiry and emails it. `POST /api/auth/verify-code` re-checks limits, compares the HMAC in constant time, marks the code used atomically and issues a session.

**Magic link.** `/auth/magic/[token]` verifies the HMAC-stored token once, consumes it and creates the same session. Expired or used links land on `/auth/magic/expired`.

**Rate limiting.** `checkRateLimit()` (`lib/auth/rate-limit.ts`) is a single atomic fixed-window upsert in `rate_limits`: on conflict it resets `count` and `windowStart` together when the window has elapsed, so concurrent requests cannot extend a window. `checkIpRateLimit()` skips unknown IPs (`0.0.0.0`) so one misconfigured proxy cannot lock out the whole installation; per-email and per-token limits still apply. All state-changing auth routes call `originGuard` (Origin host and protocol must match `APP_URL`).

| Guard | Limit | Window |
| --- | --- | --- |
| `login:email:<email>` / `login:ip` | 5 / 20 | 1 hour |
| `code:resend` IP / email cooldown | 10 / silent 60 s | 1 hour |
| `verify:ip`, `2fa:ip` | 10 / 30 | 15 min |
| `totp:<userId>`, `2fa:recovery:<userId>`, `totp:day:<userId>` | 5 / 10 / 30 | 5 min / 15 min / 24 h |
| `invite-accept` IP + per token hash | 10 each | 15 min |
| 20 invites per workspace per UTC day | advisory-locked counter | 1 day |
| `oidc:login` / `oidc:callback` | 20 / 10 | 15 min |
| `api:<tokenId>` | 300 | 1 min |

## Optional TOTP 2FA and recovery codes

```mermaid
flowchart LR
    Enroll["/account/security<br/>generate TOTP secret"] --> Enc["encryptSecret(secret)<br/>AES-256-GCM via TOTP_ENC_KEY"]
    Enc --> Store["users.totp_secret_enc<br/>users.totp_enabled = true"]
    Store --> Pending["next sign-in:<br/>sessions.mfa_pending = true"]
    Pending --> Gate["getSession() returns pending session;<br/>only /api/auth/2fa & /api/auth/recovery-code<br/>are reachable"]
    Gate --> TOTP["lib/auth/totp.ts<br/>TOTP code verification"]
    Gate --> Rec["recovery_codes<br/>recoveryHash(userId, code)<br/>consume single-use code"]
    TOTP --> Clear["clear mfa_pending"]
    Rec --> Clear
    Clear --> Full["Full session (all routes)"]
```

- Enrollment creates a **pending** session restricted to the 2FA endpoints; `getVerifiedSession()` treats `mfa_pending` sessions as logged out for every app route.
- TOTP uses a 30-second step with a ±1 window and **replay protection** via a monotonic `users.totp_last_used_step`. Rate limits are keyed by **account**, not by session. Enabling or disabling 2FA revokes all other sessions and rotates the current session cookie. `completeMfa()` clears `mfa_pending` **before** rotating the token: rotating alone would copy the pending flag to the new session, while clearing alone would leave a copied pre-MFA cookie valid.
- TOTP secrets are encrypted with `TOTP_ENC_KEY`; recovery codes are 10-character single-use HMAC hashes and generating a new set replaces the old one.
- 2FA is **optional for system admins** and can be pre-enrolled with `cli.js setup-admin-2fa`.

## Optional OIDC SSO

When all three of `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` are set, `app/api/auth/oidc/*` and `lib/auth/oidc.ts` run the authorization-code flow:

1. Redirect to the provider with a random `state` / PKCE-style nonce stored in a short-lived cookie; verify `state` on return.
2. Exchange the code for tokens with a bounded `fetch` (`AbortSignal.timeout`); all `OidcError`, state and rate-limit failures redirect generically to `/login?error=oidc_failed` so provider errors never leak details.
3. Verify the ID token signature against the provider's **JWKS**, plus issuer, audience and expiry.
4. Match `users.oidc_subject`, or provision a new **membership-less** account. SSO alone never grants workspace or admin access: an invite (or membership) and CLI promotion are still required.

## Sessions, deactivation and logout

`lib/auth/session.ts` memoizes `getSession()` per request with React `cache()`. `loadSessionByToken()` **joins `sessions` to `users`** and filters `users.deactivated_at IS NULL`, so a sign-in racing a deactivation is still dead. `last_seen_at` is throttled to once per 5 minutes. `/account/security` lists sessions with device metadata (user agent, IP) and lets the user revoke individual sessions or all of them.

**Deactivation, never deletion:** system admins deactivate users in `/admin/users`. Deactivation revokes all sessions and API tokens immediately, empties `Ctx` for every path (web, API token, automation actor, feed, integration) and is audited in `admin_audit`. The last active system admin and self-deactivation are refused.

![Account security settings: 2FA, sessions and preferences](../screenshots/11-account.png)

## Next

[03 — Authorization and tenancy](03-authorization.md) explains how the authenticated user becomes a `Ctx` and what they may do.
