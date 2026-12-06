# Current phase

**Phase 4: Comments, Replies, Mentions, Notifications** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills to use: `design-system`, `permissions`, `testing`

## Goal

Slack-like discussion on issues.

## Tasks

- [ ] Comment thread with one-level replies, edit, soft delete (owner/admin can delete any)
- [ ] Slack-style comment layout with hover toolbar
- [ ] `@` mention autocomplete (workspace members), stored in `comment_mentions` on save; also in descriptions
- [ ] Notifications table, bell dropdown, unread count, mark read
- [ ] Email notifications via the worker for assignment, mention, reply, and status change on watched issues
- [ ] User notification preferences (email on/off per type) and optional daily digest

## Done when

Mentioning someone creates an in-app notification and an email; replies stay one level deep; preferences are respected.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

## Notes / decisions made during this phase

- Phase 4 implementation is in progress; tasks above remain unchecked pending verification and user confirmation.
- `UI_CHECKLIST.md` has been reset to a Phase 4 confirmation list for issue discussion, notifications and preferences.

---

Next: **Phase 5 — Attachments** (see `docs/project-plan.md` section 6).
