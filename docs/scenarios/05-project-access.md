# 05 — Restricted project and access requests

**Duration:** ~5 minutes · **Type:** Project governance life cycle · **Roles:** workspace owner, project lead, member

## The story

A workspace owner creates a restricted project, a member asks for access, the lead approves with a viewer role, the team configures fields and templates, and the project is eventually archived and restored.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`.
2. Sign in as `owner@example.test`, `member@example.test` and `viewer@example.test` in separate contexts.

## Scene 1: Create a restricted project (0:00–1:00)

**Screen:** Projects → Create project.

**Do**
1. Create project `Mobile App` with key `MOB`, lead `Demo Member`.
2. Turn on **Restricted** in Project settings and add `Demo Owner` as lead.
3. Show the project disappears for `viewer@example.test` (not listed, opening the URL returns not found).

**Say:** "Restricted projects are hidden from unlisted members entirely — existence isn't revealed, only a not-found response."

## Scene 2: Request and approve access (1:00–2:00)

**Screen:** Member session → Projects; Owner session → Access requests.

**Do**
1. As `viewer@example.test`, show `Mobile App` is invisible; request access by name/key if the workspace allows it, or have the lead add them.
2. As the lead, set the member's project role to **Viewer** and show the audit entry.
3. Switch back to the member: the project now appears with read-only navigation; edit actions are absent.
4. Demote/remove the member and show their access disappears immediately (trigger `memberships_revoke_access` semantics).

**Say:** "Project roles are explicit on restricted projects. Granting and revoking take effect on the next request, because access is re-resolved from the database every time."

## Scene 3: Configure the project (2:00–3:30)

**Screen:** Project settings.

**Do**
1. Add a custom status `Review`, a ticket type `Spike`, and a custom field `Platform` (select: iOS, Android).
2. Add a label `mobile`, a component `Auth`, and a release `v1.0`.
3. Save a ticket template `Bug report` with title prefix, checklist and default type.
4. Pick a built-in Lucide icon for the project and show it in the rail and breadcrumb.

**Say:** "A project defines its own vocabulary — statuses, types, fields, components, releases and templates — while the workspace keeps shared standards."

## Scene 4: Create through the template (3:30–4:15)

**Screen:** Create Ticket in `MOB`.

**Do**
1. Pick the `Bug report` template; show type and title prefill and checklist/subtasks merge on create.
2. Set `Platform = iOS`, component `Auth`, release `v1.0`, and save.
3. Open the ticket and show the custom field, checklist and release.

**Say:** "Templates remove the repetitive setup without overriding the fields you choose explicitly."

## Scene 5: Archive and restore (4:15–5:00)

**Screen:** Project settings.

**Do**
1. Archive `MOB`; show it leaves the project list and its tickets leave board/backlog/search.
2. Restore it; show the project and its tickets return with their history intact.

**Say:** "Archiving a project is reversible and keeps all its data."

## Expected results

- Restricted project is 404 for unlisted members; listed viewer gets read-only access.
- Role changes take effect immediately; config changes appear in create dialogs and ticket details.
- Template applies defaults while explicit caller values win.
- Archive hides the project; restore brings it back intact.

## Feature combinations exercised

Project restricted switch · project roles & access requests · workspace/project settings · custom statuses/types/fields · labels/components/releases · ticket templates & checklist · project icons · archive/restore.
