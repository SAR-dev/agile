# Current phase

**Phase 6: Linked Issues — in progress** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `db-schema-drizzle`, `permissions`

## Goal

Relationships between issues: blocks / is blocked by, relates to, duplicates / is duplicated by.

## Tasks

- [ ] `issue_links` write side: create/remove link; block self-links and duplicates; inverse-pair handling
- [ ] "Link issue" dialog with real search (replace demo data)
- [ ] Cross-project links within a workspace
- [ ] "Blocked" badge on cards and rows when an unresolved blocker exists
- [ ] `link_added` / `link_removed` events in the activity log
- [ ] Tests

## Done when

Links appear on both issues with the correct inverse labels, and blocked badges update when blockers are resolved.

## Notes / decisions made during this phase

- Relations are stored canonical: `blocks` (blocker → blocked) and `duplicates` (dup → original) plus
  symmetric `relates`. "Is blocked by" / "is duplicated by" store the row from the other side's
  perspective; inverse labels are derived on read (already implemented in `buildDetail`).
- A blocker in `done` status no longer counts as blocking.

---

Previous: **Phase 5 — Attachments — complete.**
RustFS private bucket, two-phase presigned uploads (25 MB, blocked extensions, MIME sniffing),
issue page upload/list/preview/delete, comment composer attachments, inline paste/drop images
in the description editor (stored as issue-scoped attachments, validated on render),
download through permission check + short-lived signed URL, orphan cleanup job, per-workspace
quota. 20 attachment tests + 12 comment tests pass.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core
- [x] Phase 4 — Comments, Replies, Mentions, Notifications
- [x] Phase 5 — Attachments

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

---

Previous: **Phase 4 — Comments, Replies, Mentions, Notifications — complete.**
24 new integration tests (12 comments, 12 notifications); 119 tests pass in total.
`UI_CHECKLIST.md` was reset to the Phase 4 confirmation list and has been reviewed; the supplied UI fixes patch has been applied.
