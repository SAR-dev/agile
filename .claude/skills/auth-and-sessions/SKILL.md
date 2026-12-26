---

name: auth-and-sessions
description: Rules and implementation details for authentication in the lightweight Jira + wiki project - invitation-only registration, passwordless email codes, optional TOTP 2FA with recovery codes, sessions, invites and the bootstrap CLI. Use this skill whenever you touch login, registration, invites, sessions, cookies, 2FA, recovery codes, rate limiting, user creation, logout, account settings for security, or anything that creates or verifies a user identity, even for small changes.
---

# Authentication and sessions

Auth is the highest-risk code in the project. Follow these rules exactly, keep the code small and readable, and flag every change in this area for human review. Design source: `docs/architecture.md` (Authentication and sessions) and `docs/decisions.md`.

## Principles

- **Invitation only.** No public signup route or endpoint exists. A `users` row is created only when an invite is accepted, or by the bootstrap CLI (which tickets the same kind of invite).
- **Email and name are required.** The email comes from the invite and is read-only; the name is entered at registration (trimmed, 1-80 characters).
- **No account enumeration.** Requesting a login code for an unknown email returns the same response and similar timing as a known one, and sends nothing.
- Secrets are hashed or encrypted at rest; codes and tokens are single use and short lived.

## Login codes

- Generate with `crypto.randomInt(0, 1_000_000)`, zero-padded to 6 digits.
- Store `HMAC-SHA256(AUTH_SECRET, email + ":" + code)` in `login_codes.code_hash`. Store the magic-link token separately as a SHA-256 hash in `token_hash`.
- Expires after 10 minutes; usable once (`used_at`); at most 5 verification attempts (`attempts`), then the code is dead.
- Resend cooldown 60 seconds. A new code invalidates earlier unused codes for that email.
- Only create codes for users that exist, are not deactivated, and have at least one membership — or are a system admin (`users.system_role = admin`), who may sign in with no membership. Admins are promoted only by `cli.js promote-admin` on the server; never add an HTTP route for it. System admins may also enroll in 2FA — via `cli.js setup-admin-2fa --email <address>` (operator-run; the CLI prints the OTP URI and recovery codes for the operator to hand over) or self-service in Account → Security. Enrollment is optional for admins: a non-enrolled admin finishes sign-in with a full session, while an enrolled admin's session is created with `mfa_pending = true` exactly like anyone else's. Never add a login path that creates a full session for a user with 2FA enabled.
- Compare hashes with `crypto.timingSafeEqual`.

## Sessions

- Token: 32 random bytes, base64url. Send in a cookie named `__Host-session` with `HttpOnly; Secure; SameSite=Lax; Path=/`. Store only `SHA-256(token)` in `sessions.token_hash`.
- Lifetime 30 days, extended when used (update `last_seen_at` at most every few minutes, not on every request).
- After a correct email code for a user with 2FA enabled, create the session with `mfa_pending = true`. A pending session may only call the 2FA verification endpoint; every other check treats it as logged out. After a correct TOTP or recovery code, set `mfa_pending = false`.
- Session list in settings shows user agent, IP, last seen; allow revoking one or all (`revoked_at`).
- Logout revokes the session row and clears the cookie.
- Login creates a new session. The session id rotates when 2FA is disabled; enabling 2FA and verifying TOTP/recovery codes only clear `mfa_pending`.

## TOTP and recovery codes

- Library: `otplib`. 30-second step, accept a window of 1 step either side. Store `totp_last_used_step` and reject a code from a step that was already used (prevents replay).
- Setup flow: generate secret, show QR code, require a valid code to confirm before `totp_enabled` becomes true. Only then generate recovery codes.
- Secret stored encrypted with AES-256-GCM using `TOTP_ENC_KEY`; never returned to the client after setup.
- 10 recovery codes, each 10 characters from a base32 alphabet, shown once, stored as HMAC hashes, single use (`used_at`). Offer to regenerate (which invalidates the old set).
- Disabling 2FA requires a fresh valid code.

## Invites and registration

- Only workspace owners create invites (`can(ctx, "member:invite", workspace)`). The token is 32 random bytes, stored as SHA-256 in `invites.token_hash`, valid 7 days, single use, revocable.
- `/invite/[token]` shows the workspace name, inviter and the invited email (read-only). A new person enters a name and submits.
- Accepting runs in **one transaction**: check invite is valid (not expired, revoked, or accepted) and the email has no deactivated account; create the user (new person) or find the existing one; create the membership; set `accepted_at` and `accepted_by`; create the session. Any failure rolls back everything.
- An existing user opening an invite signs in with an email code first, then the membership is added.
- Rate limit invite sending per workspace per day; invite resend is capped per owner at 20/day.

## Bootstrap CLI

`cli create-workspace --name --owner-email --owner-name` creates the workspace and an owner invite and emails a one-time setup link. It is run by the server admin, never exposed over HTTP.

## Rate limits (Postgres-backed, `rate_limits` table)

| Action                                                                                                                                                                                                                  | Limit                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Request login code                                                                                                                                                                                                      | 5 per hour per email, 20 per hour per IP      |
| Verify code                                                                                                                                                                                                             | 5 attempts per code, 10 per 15 minutes per IP |
| TOTP verify                                                                                                                                                                                                             | 5 per 5 minutes per session                   |
| Send invite                                                                                                                                                                                                             | per workspace/day; resend per owner 20/day    |
| 2FA setup / confirm / regenerate / disable, recovery code                                                                                                                                                               | 10 per 15 minutes per session                 |
| Resend login code                                                                                                                                                                                                       | 10 per hour per IP (plus the send cooldown)   |
| Session revoke (one or all)                                                                                                                                                                                             | 30 per 15 minutes per user                    |
| Invite resend                                                                                                                                                                                                           | 20 per day per owner                          |
| Return a generic "too many attempts, try again later" message that does not reveal whether the account exists. Route handlers call `rateLimitGuard()` from `lib/auth/http.ts`, which turns `RateLimitError` into a 429. |

## Request protection

- Server Actions already check the Origin header; for state-changing route handlers also verify the `Origin` matches our host.
- Never put codes or tokens in URLs except the invite, magic-link and calendar-feed tokens, and send `Referrer-Policy: no-referrer` so path credentials are never leaked. Invite and magic-link pages must not load third-party resources.

## Required tests

Code expiry, single use, attempt limit, resend cooldown; unknown email gives identical response; session cookie flags; `mfa_pending` sessions cannot reach app routes; TOTP replay rejected; recovery code works once; invite expired, revoked, reused, wrong workspace; accept transaction rolls back on failure; name required; email cannot be altered; session revoke works; rate limits trigger. See the `testing` skill for helpers.

## Do not

- Add a signup page, "create account" link, or any path that creates a user without an invite.
- Log codes, tokens, session ids, TOTP secrets or recovery codes.
- Store anything secret in plaintext, in `localStorage`, or in a non-HttpOnly cookie.
- Return different messages or status codes for known and unknown emails.
- Compare secrets with `===`.
- Change this area without telling the user it needs a manual security review.
