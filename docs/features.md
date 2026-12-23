# Feature list

What the app does today, by area. This reflects the codebase on `main`. For how to use
these features, see [`user-guide.md`](user-guide.md); for the design decisions
behind them, see [`decisions.md`](decisions.md); for release-by-release
history, see the GitHub releases.

## Workspaces, projects, and access

- **Workspaces** — multi-tenant containers for projects, wiki spaces, members
  and settings; archive/restore; attachment storage quota per workspace.
- **Projects** — keyed projects (e.g. `ENG`) with settings, archive, and
  project templates/presets.
- **Workspace roles** — `owner` (full settings, members, invites) and `member`;
  invitations by email with one-time setup links (7-day expiry).
- **Per-project roles** — opt-in restriction: once a project has explicit
  members (`lead | member | viewer`), only listed users (workspace owners are
  implicit leads) can see it; unrestricted projects stay open to all workspace
  members. Viewers are read-only; leads administer the project.
- **Access requests** — workspace members can request access to restricted
  projects.
- **Project components and releases** — sub-area components (optional lead)
  and planned → active → released releases, both assigned on issues and
  managed from project settings.

## Issues and planning

- **Issues** — tasks/bugs/stories and epics with subtasks (parent rules from
  configurable issue types, not fixed enums); assignees, watchers, priorities,
  labels, estimates, due dates, components and releases.
- **Read-first pages** — issue and wiki details are folded sections with their
  forms inline; empty sections are hidden, and long lists show a count and the
  first few rows.
- **Custom statuses and issue types** — workspace-managed, ranked, color-coded
  statuses (board columns are dynamic) and issue types with parent rules.
- **Custom fields** — per-project fields (text, number, select, user, date,
  checkbox) shown on issues and in the create dialog; kind is immutable once set.
- **Comments and reactions** — threaded replies, @mentions, reactions,
  edit-your-own, author/owner delete; rich-text bodies with inline images.
- **Checklists** — checklist items on issues.
- **Attachments** — files on issues and comments via two-phase presigned
  uploads to S3-compatible storage; permission-gated short-lived download URLs.
- **Links** — related-issue links, plus dev links to pull requests/branches
  from GitHub, GitLab, Gitea or Forgejo (external title/state sync).
- **Diagrams** — draw.io embed editor in wiki pages and issue descriptions
  (when `DIAGRAMS_URL` is configured); diagrams are stored as SVG
  attachments with embedded XML and edited in place.
- **Rich editor blocks** — shared by issue descriptions and wiki pages:
  syntax-highlighted code blocks with a language picker and copy button,
  Mermaid diagrams rendered from source (a syntax error is shown instead of a
  broken diagram), PlantUML diagrams (a `plantuml` code block, drawn in the
  browser with no PlantUML server, shown as a static image; remote includes and
  the extra standard libraries such as C4 or AWS are not available; diagrams take the app's
  colours by default, and `!theme`, `skinparam` or `<style>` override them), and screenshot annotation on images (arrows, boxes, text,
  blur, crop, with undo before saving; blur and crop are burned into the saved
  image and the unredacted original is deleted), video blocks (drop, paste or
  pick a video file: it uploads as an attachment and plays in place in a Vidstack
  player (seek, volume, speed, picture-in-picture, full screen), with a download link when the browser cannot play it),
  screen recording (the browser's picker chooses a tab, window or screen, with an optional microphone; the result is previewed before it is attached as a video), audio blocks (record from the microphone with a toolbar toggle, or upload or
  paste an audio file; plays in a Vidstack audio player with a download link),
  and collapsible sections (editable title, closed by default when reading, holding
  text, code and images), and sketches (an Excalidraw drawing surface for
  shapes, arrows, freehand lines and text; each sketch is saved as an SVG
  attachment with the scene embedded, so it can be reopened and edited, and
  it needs no external service), with table row/column/cell controls,
  highlight colors and text alignment, `@` member mentions (newly mentioned
  people who can view the content are notified), a `#` issue shortcut that
  inserts a live issue chip, a `:` emoji picker, and the full `/` command list
  (headings, lists, quote, table, code, panel, collapsible and more). Videos,
  audio and sketches count against the workspace storage quota.
- **Workflow rules and enforced blocking** — per-type status transition
  matrices with required-field validators (workspace settings); moving to a
  Done-category status is refused while blockers are open, with a lead-only
  hand-confirm override recorded in the issue history.
- **Worklogs** — log and delete time entries per issue with totals.
- **Issue templates** — per-project templates for repeatable issue shapes.
- **CSV export** — of the issues list and of sprint reports.
- **Soft delete** — with matrix rules (own reported issues for members, any
  for owners); everything recoverable follows the same pattern.

## Boards, backlog, sprints, and reporting

- **Board** — drag cards between status columns; shares the issues list filter model.
- **Backlog** — fractional-rank ordering (smooth reprioritization, no integer gaps).
- **Sprints** — create, start (one active per project), complete with rollover
  of unfinished work; sprint history is preserved for reporting.
- **Sprint report** — burndown chart, scope changes, CSV export.
- **Epics page** — epic progress across child issues.
- **Roadmap** — full-height Gantt timeline with an epic → issue → subtask
  tree, sprint and release lanes, week/month/quarter zoom, dependency arrows and
  drag/resize to reschedule with successor shifting; issue sheet, filters and
  inline creation on the timeline; drag-to-link and removable dependency arrows,
  warnings for broken dependencies and work outside its epic's dates.
- **Calendar** — read-only horizontal timeline of the project's dated issues
  (bars from start to due date, zoomable by day/week/month/quarter, with a
  today marker, assignee/type/sprint/status filters and an overdue filter;
  undated issues are not shown). A bar opens the issue; editing dates stays
  on the Roadmap.
- **Meetings** (`/w/<ws>/meetings`) — workspace-level meeting records with an
  optional project tag and a wiki agenda page (auto-created in a chosen space;
  recreate if archived), attendees, outcomes, and action items that convert to
  issues in one click (in the tagged project, or a picked one), with the created
  issue linking back to its meeting. Meetings can carry a start time, duration,
  location or video link, and a type (standup, planning, retro, review, other);
  attendees are notified on invite/reschedule and reminded on the day. Action
  items can have an assignee and due date (carried onto the created issue), be
  edited, deleted, and reordered (drag or move buttons). The creator or a
  workspace owner can archive a meeting (hidden from lists, calendar, feed and
  search) and restore it. The list is paged into upcoming/past with Load more,
  with search, type, project and archived filters; the meetings calendar
  (`/meetings/calendar`, what the rail's Meetings button opens) shows the same
  meetings in a month grid or an Outlook-style week view (seven days by a
  24-hour axis, blocks sized by duration, overlaps side by side, an all-day
  strip and a now line; phones get a day list) and never mixes in issues. Saves are conflict-checked so a stale edit is refused
  instead of overwriting, and the edit page warns when the agenda page could not
  follow a rename/reschedule. Creating and editing happen on their own pages
  (`/meetings/new`, `/meetings/<id>/edit`) with the shared meeting form.
- **Baselines** — snapshots of filtered issue sets with added/removed/changed diffs.
- **Triage queue** — API/integration-created issues wait here until a human
  accepts, declines (archive), merges as a duplicate, or snoozes them (FIFO).
- **Reports** (`/w/<ws>/reports`) — aging work in progress, cycle/lead time
  (median + 85th percentile), throughput by type, created vs resolved with the
  running open total, time in status, workload by assignee, sprint commitment
  across recent sprints, and estimate vs logged time; all filterable by
  project/type/assignee/date range with CSV export. Velocity (completed points
  per finished sprint) and cumulative flow (issues per status category per day)
  remain on the sprints pages, derived from the same issue history events.
- **Workspace dashboard** — my open issues, active sprint progress, recent
  activity, and saved views.

## Search, filters, and saved views

- **Global search** (`⌘K` command palette + search page) across issues, wiki
  pages, and meetings (title, outcomes and action-item labels).
- **JQL-lite** — fielded queries (`key:`, `assignee:me`, `status:`, `label:`,
  `sprint:`, `type:`, `release:`, `component:`, `parent:`, `due:`,
  `field_<key>:`); unknown keys fall back to full text, and no SQL is built
  from raw text.
- **Advanced issue filters** — URL-driven filter model shared by list, board
  and search (status category, sprint state, labels, parent, priority,
  blocked-only, due windows, custom-field equality, unassigned).
- **Saved filters/views** — server-side per user+project, with optional sharing
  to the workspace (only the creator can share/unshare/delete).

## Wiki

- **Spaces** — keyed spaces (`DOCS`) with default access (`none | view |
  edit | admin`), explicit space members, starring, archive/restore.
- **Pages** — hierarchical pages in a TipTap rich-text editor (headings,
  tables, checklists, code, embeds); tree navigation, recents, backlinks.
- **Drafts and publishing** — explicit publish creates immutable versions;
  per-user drafts with conflict checks against the published base: changes
  to different paragraphs merge automatically, and editing the same block
  twice shows both versions to resolve instead of silently overwriting.
- **Version history** — view, diff-ready history, and restore.
- **Templates** — built-in templates (blank, how-to, release notes, …) and
  custom per-space templates.
- **Macros and embeds** — live issue chips (insert via picker; shows current
  title/status, muted when missing) and link-embed cards from pasted URLs
  (server-side Open Graph fetch with DNS pinning).
- **Per-page permissions** — optional page-level restrictions on top of space
  access (`inherit_space_access` + explicit grants; owners bypass), enforced
  across reads, search, attachments, backlinks and AI.
- **Comments and reactions** — page comments and emoji reactions.
- **Attachments on pages** — same presigned flow as issues.
- **Print view** (`…/print`) — clean printable rendering of a page.
- **View counters** — daily per-page view totals (aggregate only, no per-user
  tracking), summed into the page header count.
- **Verification (C1/C2)** — page owners, verified-by/at, review-due dates;
  a review queue for space admins and a stale-content radar (untouched and
  unviewed for 90+ days) with owner nudges, deduped weekly.

## To-do list

- **Private to-dos** — one list per user and workspace, with rich text, done and
  reopen, edit and delete.
- **Add to to-do** — one click from an issue, wiki page or comment, with a link
  back; hidden if the source is deleted or no longer accessible.

## My day

- **Daily work plan** (`/w/<ws>/my-day`) - plan a day from issues, wiki pages and comments
  (searched through the access-aware search), with invited meetings added automatically. Items
  carry server-side start/end timers (several may run at once; a forgotten timer is capped at 12
  hours and flagged), a hide-from-others toggle, notes, session editing, a carryover prompt and
  per-item time totals.
- **Team view** (`/w/<ws>/team-now`) - one 24-hour line per person who uses My day, blocks placed
  by time and labelled, running timers marked, upcoming meetings outlined, hidden items left out
  for every viewer; below it, running work first and then the day's plan per person.
- **Reports** - a daily report (item time, meetings, covered span, carryover) and a range report
  for any two dates and any person, both with CSV export.
- **First-use notice** - before the first item or timer, a confirmation says the workspace can see
  what is planned; it is acknowledged once per person.
- No mock fixtures: personal data, like to-dos.

## Notifications, feeds, and digests

- **In-app inbox** — mentions, assignments, replies, watcher and page events,
  and meeting invites, reschedules and reminders, with read/unread state.
- **Email notifications and digests** — immediate mail plus a daily digest
  sent at 08:00 in each user’s timezone.
- **Notification preferences** — per-user account settings.
- **Due-date alerts** — personal due-soon digests via the worker.
- **Personal iCalendar feed** — per-user token-protected `.ics` feed of due work
  and meetings the user attends (timed meetings included).

## Integrations, API, and automation

- **REST API v1** — bearer-token access to projects, issues CRUD + status
  transitions, sprints (create/start/complete), search (full-text + JQL-lite),
  wiki spaces/pages read, and token admin; OpenAPI document generated from the
  route Zod schemas at `/api/v1/openapi.json`.
- **API tokens** — workspace-scoped `read`/`write` tokens, hashed at rest,
  shown once, rate-limited (300/min), immediately revocable, audited;
  workspace-confined contexts (system-admin bypass does not leak across).
- **Outbound webhooks** — issue created/updated/status-changed, comment added,
  sprint completed, page published, meeting created; HMAC-SHA256 signatures, SSRF-guarded
  delivery, bounded backoff retries, delivery log.
- **Chat notifications** — Slack, Discord and Teams destinations
  (provider/generic endpoint dispatch).
- **Inbound provider webhooks** — GitHub/GitLab/Gitea/Forgejo (and generic
  HMAC-verified) endpoints that create dev links or triage intake; inbound
  integration endpoints are per-workspace subscriptions with encrypted secrets.
- **Automations** — trigger + conditions + actions rules (issue
  created/status-changed/assigned, plus a daily due-date scan): set status or
  fields (incl. custom), assign, comment as the rule owner, or call a webhook;
  writes never re-trigger rules (depth guard).
- **Jira/Confluence importer** — one-off migration of Atlassian data into an
  isolated workspace via the CLI (`lib/import`), with fixture tooling for tests.

## AI assistance (bring your own server)

- **Per-workspace AI settings** — any OpenAI-compatible endpoint (own server,
  OpenAI, OpenRouter, Ollama, …); API keys encrypted at rest; private/loopback
  targets blocked unless explicitly allowed.
- **AI drafting** — draft issue descriptions (and summarize wiki content,
  ACL-enforced) using the workspace’s server; the app ships no provider key.

## Identity, accounts, and security

- **Invitation-only access** — no public signup anywhere; accounts are created
  by accepting an invite or via the bootstrap CLI.
- **Passwordless sign-in** — emailed six-digit codes and magic links
  (single-use, expiring, attempt-limited), enumeration-safe responses.
- **Optional SSO (OIDC)** — single-provider authorization-code flow with
  JWKS-verified ID tokens, just-in-time provisioning without memberships,
  account linking from Account → Security; system-admin grants stay CLI-only.
- **Optional two-factor (TOTP)** — authenticator enrollment with recovery
  codes; optional for system admins (pre-enroll via CLI or self-enroll later),
  MFA-pending sessions locked to the second step.
- **Sessions** — list and revoke your own sessions; session cookies are
  `__Host-` prefixed, HttpOnly, Secure, SameSite=Lax.
- **Account settings** — profile (name, avatar, locale), security (2FA,
  linked SSO, sessions), notification preferences, your workspaces.
- **Deactivation** — deactivated users are signed out everywhere and their
  API tokens die with the account (system-admin action, audited).
- **Demo mode (internal demos only)** — opt-in `DEMO_MODE` for demo
  instances: the login page offers the seeded admin, owner and member roles,
  and for those three accounts the six-digit code is filled in for the visitor
  (no email is sent and their sign-in rate limits are skipped), with a "Demo
  mode" strip on the sign-in and code pages only. `pnpm demo:reset`
  restores a pristine seeded database (it refuses unless `DEMO_MODE=1` and the
  database looks like a demo one) holding the rich demo workspace: four
  realistic projects (`LK`, `ALT`, `FOM`, `KIKU`) with 48 issues, active and
  completed sprints, activity and a handbook wiki space. `pnpm seed:base` loads the minimal fixture the e2e
  specs are written against instead. Off by default; never enable it on a real
  deployment, since anyone who can reach the login endpoint can sign in as
  those accounts.

## System admin (`/admin`, system role only, CLI-granted)

- **Overview** — user/workspace totals (incl. admins, deactivated, archived)
  and recent admin activity.
- **Users** — search accounts; deactivate/reactivate, revoke all sessions,
  reset 2FA (destructive actions confirmed, all audited).
- **Workspaces** — create (with owner setup invite), archive/restore, set the
  attachment quota.
- **Activity** — installation-wide aggregates: active users (1/7/30 days),
  sign-ins (30 days), dormant accounts, recent active sessions, most-viewed
  wiki pages/spaces (30 days), never-viewed published pages, weekly
  content growth, workspaces ranked by issues, storage by workspace vs quota,
  largest attachments, and stale API tokens (unused 90+ days). Aggregate
  only — no per-user browsing history.
- **Health** — database status/latency, object-storage reachability, record
  counts, attachment bytes, background-job counts by name and state.
- **Audit log** — every privileged admin action (filterable), newest first.
- **Announcements** — publish/activate/deactivate instance-wide banner
  messages (info/warning/maintenance) from a composer with a live preview,
  a hint per style and a "show until" duration (1 hour, 1 day, 1 week, a
  custom local time, or until taken down); a "Live now" panel shows the
  current banner with one-click take-down, and history rows carry their
  status (live, waiting, off, ended).
- **Image processing** — per-context policies (issues, comments, wiki,
  project icons) for server-side compression/resizing of uploads, off by
  default, with a no-store test panel; changes are audit-logged. Upload size
  limits can be set separately for images, video, audio and other files.
- **Video processing** — per-context policies (issues, comments, wiki) for
  server-side resize and compression of uploaded videos with ffmpeg, off by
  default; the compressed file replaces the original, which is deleted.
  Settings live on their own admin page, separate from image processing.
  The result is an MP4 with even dimensions, the first video and first audio
  track only, and no container metadata (GPS, device and title tags are
  dropped). Files without a video track, such as audio recordings, are left
  as uploaded, and at most half the server's cores (1 to 4) encode at once;
  further uploads wait their turn. The maximum width and height are always
  enforced: an original larger than the maximum is replaced by the resized
  result even when that is bigger in bytes ("keep only if smaller" applies
  only to files already within the maximum). A result larger than the
  context's video upload limit is never stored; the original is kept instead.
  Videos are streamed through a temporary file, never held in memory, so the
  server's temp directory needs room for the source and the output at once.
  Compression runs in the worker after the upload finishes: the original is
  stored and playable at once, and the attachment lists show "Optimizing
  video…" until it is replaced, or a note that the original was kept. Quota is
  charged at the original size until then. Deployments without a worker
  (`JOB_DISPATCH=sweep`) keep originals, including their container metadata.
- **Virus scanning** — optional ClamAV scanning (INSTREAM over TCP) of
  uploads, with fail-closed and timeout policy set by admins on their own
  settings page that also shows the current scan status; the scanner host
  and the master kill-switch are deployment environment only, so the admin
  plane can never aim the scanner at another endpoint.
- **Two-plane model** — the system role alone grants no workspace access;
  tenant access always comes from real membership.

## Platform and experience

- **English and Japanese** — full interface and email localization (service errors are translated where they carry a catalog key; others fall back to English);
  user-written content is never translated. Japanese text renders in the
  self-hosted IBM Plex Sans JP (split by unicode-range, so only the slices a
  page uses are downloaded), with the system CJK stack as fallback.
- **Installable app (PWA)** — manifest + service worker for install on
  desktop/mobile; online-only by design (no page/API caching of workspace data).
- **Keyboard-first** — command palette (`⌘K`), quick-create (`C`), and
  `G`-chord navigation.
- **Warm Paper design system** — light-only dense UI, token-based styling.
  The `/showcase` catalogue lists every component with a grouped side nav and
  static variant galleries (every variant, size and state side by side; the
  page is public, so it uses demo data only).
- **Public pages** — marketing landing page at `/` (the same page in dev and
  Docker builds, with a product carousel and Contact us; under `DEMO_MODE` it
  also prompts visitors to sign in and try the demo), `/docs/docker` deployment guide,
  `/showcase`; signed-out visitors never see a signup path.
- **Social previews** — pages carry Open Graph and Twitter card metadata,
  and `/opengraph-image` renders a 1200×630 preview card from the runtime
  branding (app name, tagline, primary colour, host), so a rebranded
  instance shares the right card.
- **Self-hosted deployment** — one Docker Compose stack (Caddy terminates
  TLS as the only public entry point; Postgres, RustFS object storage,
  Mailpit for local dev); the published image carries the deployment bundle
  at `/deploy` so installs need no source checkout; migrations run explicitly,
  never on app start; backup/restore scripts for Postgres and attachments.
- **Serverless option** — documented Vercel free-tier deployment (Neon + R2 +
  cron-driven job endpoints) in `docs/vercel.md`.
- **Demo/mock fixture API** — read-only `/api/mock/…` fixture surface mirroring
  the real shapes for demos, screenshot smoke jobs, and tests without Postgres.

## Explicitly not included

Recorded in `docs/decisions.md` so they are not re-litigated: public
signup, dark mode, offline editing, an AI chat assistant or built-in AI
provider, native mobile apps, a plugin marketplace, real-time co-editing,
and per-user traffic/behaviour tracking.
