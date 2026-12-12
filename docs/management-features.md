# Management & wiki feature research — by wave

These are research notes for making day-to-day management easier in this app. They are organised **by delivery wave** so the sequence is executable: each wave only contains items whose prerequisites are in earlier waves (or in the same wave, listed in order).

**Waves 0–7 are complete and shipped** (through v0.13.1, 2026-12-12): the UI kit, trust fixes, the daily management loop, inbox/lists/views, planning rigour, wiki governance, roles and dev-tool integrations. Their sections were removed from this document once shipped; only the remaining work is specced below — Wave 8 (on-demand breadth), the **Later** section, and Deferred items. The primary goal is making the app easier to use day to day, so heavy items with little everyday benefit sit in a separate **Later** section outside the waves.

Item IDs are stable references from the original research. The letter tells you which source area the item came from:

| Letter | Area                                                        |
| ------ | ----------------------------------------------------------- |
| A      | Codebase audit (gaps and broken surfaces found in this app) |
| B      | Linear / Jira / Plane management patterns                   |
| C      | Wiki patterns                                               |
| D      | OpenProject planning rigour                                 |
| E      | Per-project role management                                 |
| F      | Ticket watching                                             |
| G      | Dev-tool integrations                                       |

Nothing here is committed scope. `docs/roadmap.md` still owns Bulk A (real-time co-editing, spike-gated) and its explicit non-goals (public signup, dark mode, offline editing, AI chat assistant, native mobile apps, plugin marketplace). Every item below respects those non-goals and `CLAUDE.md` golden rule 1 (invitation only): nothing lets a non-member create, read or submit anything.

Claims about current behaviour ("today: …") come from an audit of `develop` at commit `24d7bcd`; re-check them before starting an item.

**Effort:** **S** days, **M** ~1 week, **L** multi-week. Every estimate includes tests and `messages/en.json` + `messages/ja.json` strings (golden rule 10).
**Priority:** **P0** correctness/trust, **P1** daily friction, **P2** power, **P3** later.
**⚑ schema:** likely needs a schema change or data migration. Ask before designing it (golden rule 9); migrations get human review (golden rule 7).

## Critical paths (remaining)

- A2b → A14b (A2b shipped in Wave 3)
- G9 + B1 → G10 (both shipped in Waves 7 and 3)

---

## Wave 8 — Breadth (S to M)

Depends on Waves 1–7 foundations; several items only if demand shows.

**Done when:** pulled item by item on demand; no wave-level exit criterion.

- **B8. Views & layouts** — P2, M each. Calendar by due date (needs nothing
  new — due dates exist); inline cell editing in issues table (needs A5's
  server bulk/update paths); board card-field config + swimlanes by
  label/release/priority.
- **B9. Insights** — P2, M. Lead/cycle time, throughput, aging, WIP limits,
  workload by assignee (from `issue_events`); export reuses D10a (Wave 2).
- **B7. Project status updates** — P2, M, ⚑ schema. Periodic health posts
  (on-track/at-risk + narrative) on the roadmap page, optional weekly mail.
  Pairs with B2 digests.
- **C5. Space analytics** — P2, S–M. Most-viewed/orphan/never-viewed pages
  per space (daily views already collected).
- **C9. My unresolved comments inbox** — P2, S–M. Cross-wiki threads awaiting
  you; data exists.
- **C7. Page backlinks** — P2, M. Page↔page internal-link graph panel
  (issue↔page refs exist today).
- **C8. Pinned pages / space-home curation** — P2, S.
- **C10. Markdown import/export** — P2, M/S. Paste/import GFM; export .md
  (print-to-PDF exists).
- **C11. Space default template** — P2, S–M. Needs A7 (Wave 2).
- **A14b. JQL boolean layer + search pagination** — P2, M. AND/OR/NOT/parens,
  `project:`/`priority:`/`reporter:`/`created:` keys, continuation past 50
  (needs A2b).
- **B10b. Deeper keyboard flows** — P2, S–M. j/k navigation, X multi-select,
  issue-page actions (A assign, C comment), palette actions on the current
  issue, palette recents.
- **A16. Onboarding** — P2, M total. Setup checklist on empty workspace;
  settings search across the 20+ settings pages. (Import UI is D10b below;
  instance-config UI stays env-driven by design.)
- **D10b. CSV import UI** — P2, M. Guided import over the existing CLI
  importer: field mapping + dry-run report.
- **G10. Error/incident intake** — P3, S–M. Sentry/PagerDuty-style alerts →
  triage issues deduped by fingerprint. Lands on G9 + B1.
- **F7. Temporary watches** — P3, S–M, ⚑ schema. Expiry column + cleanup.

## Later — low value for the effort

These items have a small benefit for everyday use next to their cost: P3 items of M or more, and P2 items of M–L or L. They stay specced so nothing is lost, but no wave plans them. Pull one into a wave only when real usage asks for it.

- **A11c. Visual automation builder** — P2, L. Graphical condition/action
  editor on top of A11b's structured model + run log. Promote if
  automations still cause friction after A11b ships.
- **D1. Gantt-lite timeline** — P2, M–L, ⚑ schema. Start dates on issues
  first (prerequisite field), read-only timeline, then drag editing, then
  dependency-aware auto-scheduling from blocks links.
- **E5. Reusable role schemes** — P2, M–L, ⚑ schema. Jira-style named role
  assignments shared across projects. Revisit once several projects share
  the same role shape and E4 presets stop being enough.
- **E6. Permission matrix per role** — P3, L, ⚑ schema. Toggleable
  capabilities replacing fixed tiers; biggest `can()` rework. Only if tiers
  chafe.
- **E8. Groups as role actors** — P3, M–L, ⚑ schema. Needs a groups concept;
  schemes (E5) can adopt group actors later.
- **E11. View-as-role preview** — P3, M. Impersonation-adjacent; audit
  logging + read-only semantics required. Defer until support load
  justifies.
- **F6. Per-watch notification level** — P3, M. Only if watch noise is
  reported.
- **D6. Team planner** — P3, M. Person×time workload calendar with
  overallocation highlighting.
- **G7. Deployment tracking** — P3, M. Deployment events (GitHub or G9)
  auto-transition releases; "deployed in v1.2" markers.
- **G8. Smart commits** — P3, M. `#comment`/`#time`/`#done` in commit
  messages; repo allowlists + caps + service-layer validation required.
  Sequence after G2/G3 trust exists.

## Deferred / explicitly not now

- **D9. Repo integration lite** — superseded by the Wave 7 integration items
  (G1–G6/G9 are the proper design).
- **F10. Smart watch suggestions** — P3. Revisit with B1 triage data.
- **C14. Suggested edits** — P3, L. Defer unless compliance-style use
  appears; drafts+publish cover solo editing.
- **Notion-style database blocks** — off-model for a Jira+wiki scope.
- **OpenProject portfolio/phase-gates, budgets/cost reporting, meetings,
  forums, placeholder users, external file-system integrations, BIM** —
  enterprise ceremony beyond this app's scale.
- **GitHub OAuth app installs, in-app PR review/diffs, two-way GitHub
  Issues mirroring, coding-agent delegation, repo browsing/code
  intelligence** — heavier than webhook-secret integrations at this scale.
- Roadmap non-goals still apply: public signup, dark mode, offline
  editing, AI chat assistant, native mobile apps, plugin marketplace.

---

_Sources: codebase audit of `develop` at `24d7bcd` (2026-12-11); Linear docs
(triage, cycles, inbox, insights, project updates, GitHub integration);
Atlassian Jira automation template library and best-practices guides; Plane
(self-hosted feature pages); OpenProject feature documentation (work
packages, Gantt scheduling, workflows, custom actions, baselines, project
templates, team planner, date alerts, roles & permissions);
Outline/Confluence/Notion wiki governance patterns. Roadmap Bulk A
(co-editing) remains in `docs/roadmap.md`._
