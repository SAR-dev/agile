# Design decisions

This page records the reasoning behind choices that are not obvious from the code. When a change reverses a decision here, update this file in the same commit.

## Product scope

- **Invitation-only.** Accounts are created by accepting an invite or through `cli.js`. There is no public sign-up or self-service workspace creation, so a public server needs no approval workflow.
- **An invite is not a sign-in.** Accepting an invite creates an account (or claims a never-used setup owner); an existing account must already be signed in. The raw token is sent only in the invite email, never in an action response.
- **Two authorization planes.** Workspace roles are `owner` and `member`; restricted projects add `lead`, `member` and `viewer` grants; wiki spaces add `none`, `view`, `edit` and `admin`. System admins administer the installation only and hold no workspace memberships. Admin promotion and demotion are CLI-only, with no HTTP or UI path.
- **Bring your own AI server.** Each workspace configures one OpenAI-compatible provider with an encrypted API key; no provider key ships with the app. AI drafts are reviewed before insertion. Workspace chat stores questions and replies privately for their author, with a 90-day retention window after the last message and up to 10 pinned chats exempt from age and count limits. Referenced content is checked against the reader's access on every question.
- **English and Japanese through `next-intl`.** Pages, validation messages, server action errors, emails and date formats are localized. URLs have no locale prefix; user-authored content is never translated.

## Application structure

- **Server components read, server actions write.** Route handlers handle auth semantics, file endpoints, integrations and health checks. Every boundary validates with Zod and returns a typed `ActionResult`.
- **One `can()` helper.** Authorization lives in `lib/permissions/can.ts`; tenant queries are scoped through the session context and join to the workspace from the resource, not from client input. See [permission-tree.md](permission-tree.md).
- **Shared ticket view.** The full page and side sheet use the same loader (`lib/tickets/view-data.ts`) and component so the two surfaces cannot drift.
- **One editor and one prose style.** Ticket descriptions, wiki pages and comments share the TipTap extension set, editor hook and `.wiki-prose` styles. Stored rich text is validated JSON with a plain-text twin column for mentions, excerpts and search.
- **Explicit Save with local drafts.** Editor text is kept in `localStorage` and sent with `expectedUpdatedAt` so stale edits conflict instead of silently overwriting another person's work.
- **Bounded list windows.** Boards, backlog, tickets, epics and search load a bounded number of items ordered by rank rather than cursor pagination. Projects are supported up to 500 active tickets; archive completed work or split projects beyond that.

## Data and storage

- **Postgres 16 + Drizzle.** Generated `tsvector` columns with GIN and trigram indexes provide search; no separate search service or vector embeddings. Japanese text also uses `ILIKE` backed by `pg_trgm` indexes.
- **Fractional ranking.** `rank text COLLATE "C"` with `rankBetween()` moves an item between neighbours without renumbering the list.
- **Soft delete** for tickets, comments, pages, page comments, attachments and worklogs; reads filter with `isNull(deletedAt)` and keep activity in `ticket_events`.
- **Sprint history on every move.** `sprint_ticket_history` closes a row when a ticket leaves a sprint, so reports use history and status events rather than guesses.
- **Two-phase presigned uploads.** Bytes go from the browser to RustFS directly. The server validates before presigning and again on confirmation (size, MIME sniffing, blocked executables, quota, virus scan). Downloads are permission-gated with short-lived signed URLs.
- **Attachments by path.** Description images reference `/api/attachments/<id>/download`, never a signed URL or external host, so saved documents stay valid.
- **Archiving a parent never strands children.** A ticket with live subtasks cannot be archived; other live children are detached with an activity event, and restoring the parent does not reattach them.
- **One development seed fixture.** `pnpm seed` loads the fixture shared by unit tests, e2e and the screenshot job; exact row counts are pinned by `tests/demo/base-seed.test.ts`.

## Security and operations

- **Cookie and origin rules.** `__Host-session` is always `HttpOnly; Secure; SameSite=Lax`. Route handlers verify `Origin`; codes and tokens are hashed or encrypted and compared in constant time.
- **Workspace-scoped API tokens.** `/api/v1` bearer tokens are 256-bit random values stored only as SHA-256 hashes, scoped to one workspace and confined inside `can()`. Creation and revocation require `workspace:manage` and are audit-logged; verification re-resolves the creator's current membership, deactivation and project roles on every request.
- **Rate limits in Postgres.** A single atomic fixed-window counter backs login, verification, TOTP, resend, session and invite limits.
- **pg-boss for jobs.** Postgres-backed email, digest and cleanup jobs; no Redis. Email failures are logged without secrets and do not fail the request. Serverless deployments use `/api/jobs/*` sweeps instead.
- **One public entry point.** No proxy ships in the Compose stack: published ports bind to loopback and the operator's HTTPS proxy terminates TLS. The `files.` host forwards paths unchanged so S3 signatures remain valid.
- **Runtime environment, not rebuilds.** Instance branding and security settings come from `lib/env.ts` so one prebuilt image serves many operators. The base Compose file has no `build:` section; local source builds layer `docker/docker-compose.build.yml` on top. Releases publish a public GHCR image carrying the deployment bundle at `/deploy`.
- **Manual migrations, never rewritten after being applied.** Drizzle generates schema SQL; custom migrations add extensions, generated columns, triggers and constraints. Destructive changes require human review and a forward migration.
- **Backups must be proven.** Nightly `pg_dump` plus RustFS sync scheduled on the host, and monthly restores into a scratch environment.

## System administration

- **Disjoint planes.** `/admin` operates on installation data; in the tenant plane an admin is an outsider. This is enforced in `loadCtxForUser()`, at every entry point that could create an overlap, and by database triggers (`memberships_no_system_admin`, `users_no_member_promotion`).
- **Optional 2FA for admins.** Enrollment is not required to sign in. Once TOTP is enabled, sign-in creates an `mfa_pending` session that only the 2FA endpoints can clear.
- **Optional OIDC SSO.** All three `OIDC_*` variables must be set. A first SSO sign-in provisions a membership-less user; workspace access still requires an invite or membership, and admin grants remain CLI-only.
- **Full audit trail.** Role changes, user controls, workspace create/archive/quota changes, announcements and reaction-emoji changes are recorded in `admin_audit`.
- **Archived workspaces are hidden** in the tenant plane, system admins included; restoration happens in `/admin/workspaces`.
- **Instance-wide announcements.** Active announcements (up to 10, with start and end windows) are fetched by `/api/announcements/active` for signed-in users; only system admins create or deactivate them.
- **Per-context image policies and virus scanning.** Admins configure image processing per upload context and toggle ClamAV scanning, fail-closed behavior and timeout in `/admin/settings/images`. The scanner endpoint itself stays environment-configured; scans run synchronously at upload confirmation.

## Wiki

- **Three-way merge on publish.** Drafts fork from a base version; publishing merges base, current and incoming at block level (`lib/wiki/merge.ts`). Non-overlapping edits combine, and conflicting blocks become conflict panels for manual resolution. `force` remains the escape hatch. Every publish appends an immutable version, so any version can be restored as a new version.
- **Page links store only a target id.** Titles, hrefs and access state resolve at render time in one batched workspace-scoped query, so renames and moves never break links and saved content never carries an unauthorized title.
- **Backlinks are derived in the version transaction.** `page_backlinks` is rewritten whenever a version is committed, so history and backlink indexes cannot disagree.
- **Macros store nothing.** Table-of-contents and child-pages macros are attribute-free atoms derived at render time.
- **Lazy page tree at 300 pages.** Smaller spaces ship the slim tree in the space layout; larger spaces load two levels and fetch children on expand. The budget is 250 bytes per node.

## UI and branding

- **Warm Paper tokens.** Light and dark colors are defined once as tokens; components use no `dark:` classes or raw hex. Color is reserved for status, priority and type.
- **Showcase-first components.** New UI components start in `/showcase` with static variants and demo data before any route uses them.
- **Runtime branding.** `APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL` and `APP_PRIMARY_COLOR` are read server-side, with strict origin and `#rrggbb` validation. An admin branding screen backed by a settings table remains a possible later tier.
- **Profile avatars and project icons.** Both use an `icon_key` / `avatar_key` convention with built-in presets or validated raster uploads (PNG, JPG, WebP; no SVG uploads) served through authenticated, workspace-scoped routes with `ETag` and short caching.

## Feedback board

- **One instance-wide board outside workspaces.** `/feedback` has no `workspace_id`; signed-in users read, post, reply and vote, authors delete their own content, and system admins delete any post or set status (`lib/feedback/access.ts`), with admin actions written to `admin_audit`.
- **Plain text only.** URLs are linked at render time as React nodes with no previews. Feedback photos use a dedicated `feedback_photos` table and image policy because attachments require a workspace.
- **No mock fixtures.** The mock API is workspace-scoped and read-only; the board is neither.

## Repeating meetings

- **Occurrences are stored rows**, not expanded on read. Outcomes, action items, reminders and the room exclusion constraint work per occurrence without special cases. A series is therefore bounded (104 meetings) and always has an end.
- **One agenda page per series.** A page per occurrence would flood the wiki. The page has no date line, and renaming one occurrence does not rename it.
- **Wall-clock time in the creator's zone.** Occurrences are computed in the zone stored on the rule, so 09:00 stays 09:00 across daylight saving changes. A skipped time moves forward; a repeated one takes the earlier instant.
- **"This and following" carries only what changed.** A new day restarts the pattern from the edited occurrence (a new rule, and later one-off moves are reset); a new time keeps each occurrence on its own day. Outcomes are never copied.
- **Monthly repeats** keep the day of month, or take the last day of a shorter month.
- The repeat rule itself (frequency, end) cannot be edited yet: archive from an occurrence and create a new series.

## Member calendars and leave

- **Meetings stay visible to the whole workspace.** Member calendars and the People page show nothing a member could not already open. Private meetings are a later phase.
- **A member's meetings are the ones they attend**, as in the personal calendar feed.
- **Leave is all-day dates** that each member records for themselves, per workspace.
- **"Busy" and "On leave" are warnings**, never a refusal. A repeating meeting is checked for its first date (or the occurrence being edited) only.
- **No mock fixtures** for leave or availability: the mock API has no read endpoint that would serve them.

## Meeting places

- **The database refuses double bookings.** A trigger derives `booked_from`/`booked_to` and an exclusion constraint rejects overlaps, so concurrent requests cannot both win. The application's earlier check only avoids creating an agenda page for a refused booking.
- **The creator's zone is stored on the meeting.** It fixes which hours an all-day booking covers, even if the creator later changes zone. Meetings from before this have it filled in when first booked.
- **Places are archived, not deleted**, and an archived place keeps its existing bookings.
- **No mock fixtures for places.** The mock `Meeting` carries `place`, but the day view and management pages have no read API.

## Error reporting

- **Self-hosted and off by default.** Bugsink is one container that uses the existing Postgres and accepts Sentry SDKs, so the DSN can point elsewhere without code changes.
- **`@sentry/node` only.** It serves both the Next.js server and the plain-Node worker, with no build plugin. Browser reporting is left out.
- **Logged errors are reported too.** Server actions and route handlers catch their errors, so Next's `onRequestError` alone would miss them.
- **Allowlist, not redaction.** Default integrations are off and errors are rebuilt from name, message and stack.

## Non-goals

- Public sign-up, offline editing of workspace data, real-time co-editing and native mobile apps.
- Per-workspace branding, built-in AI provider keys, plugin marketplace and per-user behavior tracking.
- Cursor pagination UI and a separate search service.
