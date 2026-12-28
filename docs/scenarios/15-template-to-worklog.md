# 15 — Ticket template to estimate accuracy

**Duration:** ~6 minutes · **Type:** Templated work & reporting life cycle · **Roles:** project lead, workspace member

## The story

A lead defines a reusable ticket template with a checklist and subtasks, makes it the default for a type, creates a ticket from it, works through the checklist and subtasks, logs time, and checks the estimate-vs-logged-time report against reality.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, project `DEMO`.
2. Sign in as `owner@example.test` (project lead).
3. Make sure `DEMO` has at least one open sprint and one completed sprint for the closing charts.

## Scene 1: Build a template (0:00–1:30)

**Screen:** Project settings → Ticket templates.

**Do**
1. Click **Add template**; name it `Bug fix starter`, type **Bug**, prefilled title `Investigate: `, description `Reproduce, diagnose, fix, verify.`
2. Checklist (one item per line): `[ ] Reproduce with a sample file`, `[ ] Root-cause in code`, `[x] Add regression test plan`.
3. Subtasks (one title per line): `Write failing test`, `Implement fix`.
4. Check **Use as the default template for this type** and save; show the **Default** lozenge.

**Say:** "Templates capture the shape of repeatable work — a starting description, a checklist and even the subtasks — so a bug never starts as a blank page."

## Scene 2: Create from template (1:30–2:30)

**Screen:** Backlog → Create Ticket.

**Do**
1. Open the create dialog and choose type **Bug**; show the template's prefilled title, description, checklist and subtasks arrive automatically.
2. Set the summary to `Investigate: CSV export mojibake`, estimate **5 points**, and create the ticket.
3. Open the ticket: show the checklist (including the pre-checked item) and the two linked subtasks with their parent set to the new ticket.

**Say:** "The default template applies itself as soon as the type is picked, and the estimate still comes from the person creating the work."

## Scene 3: Checklist, subtasks and transitions (2:30–4:00)

**Screen:** Ticket detail.

**Do**
1. Toggle the checklist items and reorder one; show the changes persist after reload and appear in Activity (`checked off checklist item …`).
2. Move both subtasks to **Done**, then move the parent to **In progress** and **Done**.
3. Show the parent's progress reflects finished children and the status written to `resolved_at`.

**Say:** "Checklists and subtasks are both part of the same hierarchy, so progress rolls up while every individual change stays in the activity trail."

## Scene 4: Time tracking and estimate accuracy (4:00–5:30)

**Screen:** Ticket detail → Time tracking, then Reports.

**Do**
1. Expand **Time tracking**, click **Log time** to open the inline form, and log `3h 30m` against the parent with a short note (and `30m` against one subtask); show both entries and the total.
2. Open **Reports → Estimate accuracy** and show "Estimate vs logged time" including the new ticket (5 points estimated, 4h logged).
3. Open **Reports → Workload** and show open work ignores the date range by design.

**Say:** "Logged time attaches to individual tickets while aggregate reports roll it up — estimate accuracy compares the plan to what actually happened."

## Scene 5: Repeat the template (5:30–6:00)

**Screen:** Project settings → Ticket templates → `Repeat…`.

**Do**
1. Create a recurring repeat of `Bug fix starter` (e.g. weekly, starting next week); show **Next run** and **Pause / Resume / Delete repeat** controls.
2. Pause and resume the repeat; show the state persists.

**Say:** "The same template can also seed recurring work, with a visible next run that an operator can pause at any time."

## Expected results

- Default template prefills title, description, checklist (including `[x]` done items) and subtasks on creation.
- Checklist toggles/reorder and subtask completion persist and appear in Activity.
- Worklogs total correctly; Estimate accuracy and Workload reports honour the project.
- Recurring template repeat can be created, paused and resumed.

## Feature combinations exercised

Ticket templates · default-by-type · checklists · subtasks · status transitions · worklogs · estimate accuracy · workload · recurring template repeats.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see [14](14-full-scenario-qa-run.md) for the execution log.
