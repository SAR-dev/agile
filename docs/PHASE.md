# Current phase

**Phase 4: Comments, Replies, Mentions, Notifications — complete** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `design-system`, `permissions`, `testing`

## Goal

Slack-like discussion on issues.

## Tasks

- [x] Comment thread with one-level replies, edit, soft delete (owner/admin can delete any)
- [x] Slack-style comment layout with hover toolbar
- [x] `@` mention autocomplete (workspace members), stored in `comment_mentions` on save; also in descriptions
- [x] Notifications table, bell dropdown, unread count, mark read
- [x] Email notifications via the worker for assignment, mention, reply, and status change on watched issues
- [x] User notification preferences (email on/off per type) and optional daily digest

## Done when

Mentioning someone creates an in-app notification and an email; replies stay one level deep; preferences are respected.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core
- [x] Phase 4 — Comments, Replies, Mentions, Notifications

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

## Notes / decisions made during this phase

- Phase 4 implemented: comment threads, one-level replies, mention autocomplete and parsing, reactions, tombstones, notifications with bell dropdown, preferences, digest and preference-aware email jobs.
- 24 new integration tests (12 comments, 12 notifications); 119 tests pass in total.
- `UI_CHECKLIST.md` was reset to the Phase 4 confirmation list and has been reviewed; the supplied UI fixes patch has been applied.

---

Next: **Phase 5 — Attachments** (see `docs/project-plan.md` section 6).
