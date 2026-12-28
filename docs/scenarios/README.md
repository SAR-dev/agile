# Lifecycle scenarios

Practical, end-to-end walkthroughs for exercising Agile as a whole product, not one feature at a time. Each scenario is a screen-recording / manual QA script with setup, ordered actions, voiceover lines, expected results, and the feature combinations it exercises.

Use them for demos, release QA, and onboarding new contributors to the product's flows.

Files verified against the app on 2026-12-28 carry a **Known errors / corrections** section documenting script corrections and any app bugs found during QA — every app bug found has since been fixed and re-verified end-to-end. Scenario 12 is the execution log for scenario 01.

| # | Scenario | Feature combination |
| --- | --- | --- |
| 01 | [Running a sprint from start to finish](01-sprint-lifecycle.md) | Sprints, backlog, board, estimates, capacity, velocity, blocking, scope, rollover |
| 02 | [Bug to fix: triage, links and workflow](02-bug-to-fix.md) | Triage, ticket links, mentions, notifications, workflow rules, worklogs, activity |
| 03 | [Wiki page: draft to archive](03-wiki-lifecycle.md) | Spaces, ACLs, nested pages, drafts, three-way merge, versions, backlinks, labels, review |
| 04 | [Meeting to action item](04-meeting-lifecycle.md) | Meetings, agenda wiki pages, attendees, attachments, action items → tickets, calendar |
| 05 | [Restricted project and access requests](05-project-access.md) | Project roles, access requests, custom fields, statuses, templates, icons, archive |
| 06 | [Reports, filters and baselines](06-reporting-lifecycle.md) | Saved filters, baselines, flow/cycle/lead time, aging, workload, CSV export |
| 07 | [A day in personal planning](07-personal-planning.md) | Day plan, timers, to-dos, team view, private notes, notification inbox, `.ics` feed |
| 08 | [AI chat from question to action](08-ai-chat-lifecycle.md) | AI settings, project/ticket/wiki chat, `@` references, files, folders, history |
| 09 | [Git event to automation](09-integration-automation.md) | Inbound Git webhooks, PR/dev links, CI checks, automations, outbound webhooks, tokens |
| 10 | [Roadmap to release](10-roadmap-release.md) | Epics, roadmap, dependencies, components, releases, bulk edit, baselines |
| 11 | [Operator onboarding and admin controls](11-admin-lifecycle.md) | Invites, workspace setup, quotas, announcements, image/virus settings, audit, deactivation |
| 12 | [Executed sprint QA run](12-sprint-qa-run.md) | QA log of scenario 01: DB assertions and four bugs found & fixed |
| 13 | [Drag by handle, then click the card](13-board-drag-then-click.md) | Board drag handle, unsaved moves, docked ticket panel, click-after-drag regression |
| 14 | [Full scenario execution log](14-full-scenario-qa-run.md) | QA log for all scenarios: bugs found, fixed and pushed |
| 15 | [Ticket template to estimate accuracy](15-template-to-worklog.md) | Templates, default-by-type, checklists, subtasks, worklogs, estimate accuracy, recurring repeats |
| 16 | [Moving a ticket across projects](16-cross-project-move.md) | Cross-project move, renumbering, label mapping, subtree, sprint history, links, restrictions |
| 17 | [Restricted wiki, mentions and two-factor login](17-restricted-wiki-2fa.md) | Space ACLs, page restrictions, search ACLs, mentions, TOTP 2FA, recovery codes, admin reset |
| 18 | [Workspace archive, API gating and restore](18-workspace-archive-restore.md) | Tenant archive/restore, session/API/feed gating, admin audit, health checks |
| 19 | [Comments on tickets and wiki pages](19-comments-lifecycle.md) | Rich comments, mentions, replies, reactions, pinning, close/reopen, wiki inline comments, viewer ACLs |
| 20 | [Editor input parsing](20-editor-input-parsing.md) | Wiki/ticket/comment editors, Markdown paste, TipTap JSON validation, safe links, XSS inertness |
| 21 | [Linked tickets and the blocking graph](21-linked-tickets.md) | All five link relations, inverses, Blocked badge, lead override, cycle prevention, cross-project ACLs |
| 22 | [Child tickets and hierarchy rules](22-child-tickets.md) | Subtasks, progress rollup, sprint inheritance, parent-type/cycle/depth checks, subtree move, archive guard |

## How to use these

1. Reset the dev database (`pnpm seed` for the base fixture, or `scripts/reset-and-seed.sh` for the 1,000-ticket dataset).
2. Follow **Before you record** exactly — most scenarios depend on clean state.
3. Run one silent rehearsal, reset again, then record at 1280px or wider with personal data and bookmarks hidden.
4. Check the **Expected results** section before declaring the run green; a scene can look right while the underlying numbers are wrong.
