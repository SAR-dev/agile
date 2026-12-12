# Design decisions

This page explains why the app works the way it does. You will find the reasoning behind choices that are not obvious from the code. When a new decision changes one of these rules, update this file in the same commit.

The decisions are grouped by area: product scope, the installable app, application structure, data and storage, security and operations, system admin controls, and what is deliberately out of scope.

## Product scope

- **Invitation only.** Accounts are created by accepting an invite or by the bootstrap CLI. There is no public signup and no self-service workspace creation. This keeps the app safe on a public server without an approval workflow.
- **Public marketing page at `/`, still no signup.** Signed-out visitors see a static page that describes the product and links to `/login`; signed-in people are redirected to `/w` as before. The page never offers account creation. Its claims must stay inside the scope listed under "Deferred / explicitly out".
- **Workspace roles (`owner`, `member`), per-project roles on restricted projects, plus a system role.** All members see all projects by default. A project with any `project_members` rows becomes restricted: only listed users (plus workspace owners as implicit leads) keep access, resolved as `lead`/`member`/`viewer` in `can()`. Wiki spaces add their own access levels. A system admin (`users.system_role = admin`) administers the installation only and gets no workspace access without a membership; promotion/demotion is by a server operator through `cli.js` only, with no HTTP or UI path to grant it. The member role is authoritative for permissions: `projects.lead_id` is only the displayed primary lead and must always hold the lead role — on an already-restricted project setting it grants the role (on an open project it stays a display pointer, since any member row would restrict the project), demoting/removing the primary lead clears the pointer, and a restricted project can never lose its last listed lead while other rows remain (migration `0036` backfilled existing primary leads additively).
- **Bring your own AI server.** Each workspace can connect one OpenAI-compatible AI server (OpenAI, OpenRouter, vLLM, LM Studio, Ollama), configured by owners under Settings → AI; the project ships no provider key. API keys are encrypted with AES-256-GCM and are write-only in the UI. AI output is a draft the user previews and inserts; nothing is saved automatically and no prompt or completion is stored. Private and loopback servers stay blocked unless the operator sets `AI_ALLOW_PRIVATE_NETWORK=1`.
- **English and Japanese through `next-intl`.** The whole app is localised: pages, server action errors, validation messages, emails and date formats. URLs keep no locale prefix; the locale comes from the signed-in user's setting, then a cookie, then `Accept-Language`. Issue, page and comment content is never translated. AI drafts follow the user's UI language.
- **Light theme only**, Warm Paper tokens, dense 32px controls. Color is reserved for status, priority and type; no `dark:` variants.

## Installable app (PWA)

- **Installable, but online only.** The app ships a manifest, icons and a minimal service worker so people can install it on a computer or phone. The worker never caches pages, data, server actions or API responses: workspace content is private and per-user, and offline copies could outlive a sign-out or a removed membership. Only content-hashed build files and a static offline page are cached. Real offline editing would need its own design (conflict handling, encryption, wipe on sign-out) and is out of scope.
- **Version comes from the release.** `scripts/release.sh --version` is the single source of truth. It is passed to the Docker build and stamped into `public/sw.js`, so every release gets a new cache name and clients update by themselves. There is no separate version file to keep in sync.
- **No new dependency.** The feature uses Next.js's built-in manifest support and about 60 lines of plain JavaScript instead of a PWA plugin, which keeps the worker easy to audit.

## Application structure

- **Server components read, server actions write.** Route handlers are used for auth (cookie/JSON semantics), file endpoints and health checks. Every boundary parses with Zod and returns a typed `ActionResult`.
- **One `can()` helper.** Permissions live in `lib/permissions/can.ts`; no inline role checks. Every tenant query is scoped through the session context and joins to the workspace from the resource, not from client input. Tenant decisions ignore the system role entirely — admins are authorized by membership exactly like anyone else; `isSystemAdmin()` gates only the installation-wide admin plane. Services use `roleIn()`/`isOwnerIn()`/`isVisibleWorkspace()` for role and visibility decisions. Admin role changes are recorded in `admin_audit`.
- **Shared `IssueView`.** The full page and the side sheet are fed by the same `lib/issues/view-data.ts` loader and render the same component, so the two surfaces cannot drift.
- **Descriptions are TipTap JSON.** Storing validated JSON instead of rendered HTML avoids lossy round-trips; images point at attachment download paths and are validated at the boundary. Plain text is only a fallback for pre-JSON data.
- **One editor, one prose style.** Issue descriptions and wiki pages share the TipTap extension list (`components/wiki/editor/extensions.ts`), the `useWikiEditor` hook and the `.wiki-prose` styles, so the editor and the published view render identical markup. Wiki content is validated by the same structural checks as descriptions (`lib/editor/validate-content.ts`, golden rule 5) at the schema boundary. Confluence panels map to a real `panel` node (kind enum, glyph + colour) in the editor, validator, sanitizer and import converters — not a blockquote. Issue chips (`issue` node) embed a live issue reference and pasted URLs become link embeds (`linkEmbed` node) whose Open Graph metadata is fetched server-side with DNS pinning (`lib/editor/link-embed.ts`); both are in the shared extension set.
- **Explicit Save with local drafts.** Editor text is kept in `localStorage` and saved on demand. Sends `expectedUpdatedAt` so stale edits conflict instead of silently overwriting another person's work.
- **Local-first UI state.** Drafts, staged files and upload queues stay in the browser. Saved filters are server-side per user and project (`saved_filters`, roadmap Phase 0) so they follow the signed-in user across devices; they were browser-local before.

## Data and storage

- **Postgres 16 + Drizzle.** Generated `tsvector` columns with GIN/trigram indexes implement search; no separate search service and no vector embeddings. Japanese has no word boundaries for the `simple` configuration, so body matches also use `ILIKE` backed by `pg_trgm` GIN indexes (no extra extension or service).
- **Fractional ranking.** `rank text COLLATE 'C'` with `rankBetween()` means moving an issue inserts between neighbours without renumbering the whole list.
- **Soft delete** for issues, comments, pages, page comments, attachments and worklogs; reads filter with `isNull(deletedAt)`. Activity is kept in `issue_events`.
- **Sprint history is written on every move.** `sprint_issue_history` closes a row when an issue leaves a sprint, so completion and burndown are computed from history plus status events rather than guesses.
- **Two-phase presigned uploads.** Bytes go browser → RustFS directly; the server validates before the presign and again on confirmation (size, MIME sniff, blocked executables, quota). Downloads are permission-gated and use short-lived signed URLs.
- **Attachments by path.** Description images reference `/api/attachments/<id>/download`, never a signed URL or external host, so stored documents stay valid and safe.
- **pg-boss for jobs.** Postgres-backed queue for email and cleanup; no Redis. Email failures are logged without secrets and do not fail requests. The daily digest is a scheduled job that batches unread notifications for opted-in users.
- **Bounded list windows instead of pagination.** Boards, backlog, issues, epics and search load at most 50 issues per view (service cap 200, search 20 per tab) ordered by rank; there is no cursor UI. A project is supported up to 500 active issues; above that, archive completed work or split projects. The F9/K9 scale checks exercise a 500-issue project.

## Security and operations

- **Cookie and origin rules.** `__Host-session` is always `HttpOnly; Secure; SameSite=Lax`; route handlers verify `Origin`; codes/tokens are hashed or encrypted and compared in constant time. Auth changes require a manual security review.
- **REST API v1 (roadmap Phase 7).** Route handlers now also serve the public API under `/api/v1/…` (issues CRUD + transitions, projects, sprints, search, wiki read, token admin). Bearer API tokens are workspace-scoped and built into a confined `Ctx`; `read`/`write` scopes are enforced inside `can()`, and creating or using a token requires the creator's real membership in the token's workspace (no system-admin exemption). `/api/v1/openapi.json` is generated from the route Zod schemas.
- **Rate limits in Postgres.** A single atomic fixed-window counter backs login, verification, TOTP, resend, session and invite limits. Route handlers share `rateLimitGuard()`.
- **One public entry point.** Caddy terminates TLS and sets security headers; Postgres and RustFS stay on the Compose network. The `files.` host forwards paths unchanged so S3 signatures remain valid.
- **Backups must be proven.** Nightly `pg_dump` plus RustFS sync, scheduled on the host; monthly restores into a scratch database. A backup that was never restored is not a backup.
- **Migrations are never rewritten after being applied.** Drizzle generates schema SQL; hand-written migrations add extensions, triggers and indexes. Destructive changes need human review and a forward migration.

## System admin controls

- **Optional 2FA for system admins.** Enrollment is not required to sign in: a non-enrolled admin gets a full session from either the email-code or magic-link path. Once TOTP is enabled — pre-enrolled by the operator with `cli.js setup-admin-2fa` (the OTP URI and recovery codes are handed over by the operator) or self-enrolled in Account → Security — sign-in creates an `mfa_pending` session that only the TOTP/recovery-code endpoints can clear, exactly like ordinary users.
- **Optional SSO (OIDC), invite-only still holds.** With `OIDC_ISSUER_URL`/`OIDC_CLIENT_ID`/`OIDC_CLIENT_SECRET` set, users can sign in through the instance's single provider (authorization code flow, JWKS-verified ID token, DNS-pinned fetches in `lib/auth/oidc.ts`) or link it from Account → Security. A first SSO sign-in provisions a membership-less user; workspace access still requires an invite or membership. TOTP-enrolled users keep the pending-session step, and system-admin grants stay CLI-only.
- **Workspace creation in the admin UI.** System admins can create a workspace with an owner invite from `/admin/workspaces`; the CLI remains the bootstrap path for the first workspace/admin. The one-time setup link is shown once in the UI as a fallback if email delivery fails.
- **Full audit for privileged actions.** Role changes, user controls, workspace create/archive/quota changes and announcements are recorded in `admin_audit`.
- **Archived workspaces are hidden.** Nobody can list or open an archived workspace in the tenant plane, system admins included; admins restore it from the system plane (`/admin/workspaces`). Quota overrides live on the workspace row.
- **Announcements are instance-wide.** A client component fetches the newest active announcement from `/api/announcements/active` for signed-in users; `startsAt`/`endsAt` control the window and kinds are `info`, `warning` or `maintenance`. Only system admins can create or deactivate them.

## Deferred / explicitly out

Real-time co-editing, offline use and offline editing (the installable app is online only), custom workflows, dark mode, third-party integrations, an AI chat assistant, and public signup. A one-off Jira/Confluence importer is a migration rather than an integration (`lib/import`, `docs/runbook.md`). List pagination is not implemented in the UI (see the bounded 50-item window and 500-issue limit above). The one remaining phased plan (real-time co-editing) lives in `docs/roadmap.md`; items listed as explicitly not planned there stay out.
