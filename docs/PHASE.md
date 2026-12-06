# Current phase

**Phase 5: Attachments — in progress** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `permissions`, `db-schema-drizzle`, `design-system`

## Goal

Uploads on issues and comments, stored in the private RustFS bucket.

## Tasks

- [ ] RustFS bucket setup (private), presigned PUT upload from the browser
- [ ] Limits: 25 MB per file, blocked executable extensions, MIME sniffing on confirm
- [ ] Upload via button, drag-and-drop, and paste into the editor; inline images; file list with size and uploader
- [ ] Download through a permission check, then a short-lived signed URL
- [ ] Delete attachment; orphan cleanup job
- [ ] Quotas per workspace (simple counter)

## Done when

Images paste inline in comments, files attach to issues, unauthorized users cannot fetch files.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core
- [x] Phase 4 — Comments, Replies, Mentions, Notifications

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

## Notes / decisions made during this phase

_(none yet)_

---

Previous: **Phase 4 — Comments, Replies, Mentions, Notifications — complete.**
24 new integration tests (12 comments, 12 notifications); 119 tests pass in total.
`UI_CHECKLIST.md` was reset to the Phase 4 confirmation list and has been reviewed; the supplied UI fixes patch has been applied.
