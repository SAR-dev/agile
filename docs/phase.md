# Current phase

**Phase 7: Wiki — not started** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `editor-tiptap`, `permissions`, `frontend-design`

## Goal

Confluence-style docs integrated with issues.

## Tasks

- [ ] Spaces (create, key, settings, view/edit/admin permissions)
- [ ] Page tree in the sidebar with drag-to-reorder and nesting
- [ ] Page editor (TipTap): headings, tables, code blocks, callouts, task lists, images, 760px reading column, optional outline
- [ ] Autosave drafts and explicit publish; version history with diff and restore
- [ ] Edit-conflict warning (compare base version on save)
- [ ] Page comments: page-level and inline (anchored to selected text), replies, mentions, resolve
- [ ] Issue integration: paste `ENG-42` to render a live status chip; "Create issue from selection"; `page_issue_refs` backlinks shown on the issue as "Mentioned in"
- [ ] Templates: meeting notes, sprint retro, spec, decision record
- [ ] Page attachments reuse Phase 5
- [ ] Archive and restore pages

## Done when

A team can write, nest, version, and comment on pages; issue chips and backlinks work in both directions.

## Notes / decisions made during this phase

(none yet)

---

Previous: **Phase 6 — Linked Issues — complete.**
Canonical link storage in `issue_links` (`blocks` blocker → blocked, `duplicates` dup → original,
symmetric `relates` with the lower UUID as source — enforced by the `issue_links_relates_canonical_check`
constraint in migration 0003); self-links, duplicates and inverse pairs rejected; cross-project links
within a workspace allowed, cross-workspace hidden as not found; live-search "Link issue" dialog
(`searchLinkableIssuesAction`); per-chip remove; blocked badge on list rows (cards and issue header
already had it); `link_added` / `link_removed` events on both issues; done blockers clear the badge.
Relation labels are the full set: `blocks`, `is blocked by`, `relates to`, `duplicates`, `is duplicated by`
(service, types, UI and plan agree). 6 new link tests; 145 tests pass in total.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core
- [x] Phase 4 — Comments, Replies, Mentions, Notifications
- [x] Phase 5 — Attachments
- [x] Phase 6 — Linked Issues

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

---

Previous: **Phase 5 — Attachments — complete.**
RustFS private bucket, two-phase presigned uploads (25 MB, blocked extensions, MIME sniffing),
issue page upload/list/preview/delete, comment composer attachments, inline paste/drop images
in the description editor (stored as issue-scoped attachments, validated on render),
download through permission check + short-lived signed URL, orphan cleanup job, per-workspace
quota. 20 attachment tests + 12 comment tests pass.

---

Previous: **Phase 4 — Comments, Replies, Mentions, Notifications — complete.**
24 new integration tests (12 comments, 12 notifications); 119 tests pass in total.
`UI_CHECKLIST.md` was reset to the Phase 4 confirmation list and has been reviewed; the supplied UI fixes patch has been applied.
