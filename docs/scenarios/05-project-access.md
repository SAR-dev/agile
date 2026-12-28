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
3. Show the project disappears for `viewer@example.test`: it is absent from lists, and opening `/w/demo/p/MOB/board` directly shows a "`Mobile App` is restricted" gate with **Request access** (a deliberate trade-off — other project URLs return not found).

**Say:** "Restricted projects are hidden from unlisted members: no listing, no search hits — and the board deep link shows a request-access gate instead of the board."

## Scene 2: Request and approve access (1:00–2:00)

**Screen:** Member session → Projects; Owner session → Access requests.

**Do**
1. As `viewer@example.test`, open `/w/demo/p/MOB/board` directly (there is no name/key search): show the restricted gate, click **Request access**, optionally add a "Message for the leads", and **Send request**.
2. As the lead, approve in Project settings → **Access requests**. Approval grants the **Member** role (the audit reads "Not listed → Member").
3. Switch back to the member: set their project role to **Viewer** in Project members; the project now appears with read-only navigation. A direct board deep link for a still-unlisted member shows the gate, not a hard 404.
4. Demote/remove the member and show their access disappears on the next request (context is re-resolved from the database every request).

**Say:** "Approval grants membership; the lead still tunes the role to Viewer afterwards. Granting and revoking take effect on the next request, because access is re-resolved from the database every time."

## Scene 3: Configure the project (2:00–3:30)

**Screen:** Project settings.

**Do**
1. Add a custom status `Review` and a ticket type `Spike` under **Workspace settings → Statuses / Ticket types** (they are workspace-level, not project-level), and a custom field `Platform` (select: iOS, Android) in the project settings.
2. Add a label `mobile`, a component `Auth`, and a release `v1.0`.
3. Save a ticket template `Bug report` with a prefilled title, checklist and default type.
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

**Screen:** Project settings → Danger zone.

**Do**
1. Archive `MOB`; show it leaves the project list, rail, board/backlog URLs and ticket search.
2. Open its settings URL directly: show the **Restore project** button and click it; the project and its tickets return with history intact.

**Say:** "Archiving makes a project read-only and hides it from navigation and search, while keeping all its data — and its lead can restore it from the settings page."

## Expected results

- Restricted project is hidden from lists and search for unlisted members; the board deep link shows a Request-access gate. A listed Viewer gets read-only access (approval grants Member first — set Viewer explicitly).
- Role changes take effect immediately; config changes appear in create dialogs and ticket details.
- Template applies defaults while explicit caller values win.
- Archived project is hidden from lists, rail, board/backlog URLs and ticket search, is read-only, and can be restored from its settings page by a lead/owner.

## Feature combinations exercised

Project restricted switch · project roles & access requests · workspace/project settings · custom statuses/types/fields · labels/components/releases · ticket templates & checklist · project icons · archive/restore.

## Known errors / corrections (QA 2026-12-28)

- Both archived-project bugs (no read-only/hide enforcement and no restore) were **fixed** on 2026-12-28: archived projects are now hidden and read-only through `Ctx.archivedProjectIds` (including board/backlog/ticket search), and their settings page offers **Restore project**.
- Approval of an access request still grants **Member**, not Viewer (set the role separately afterwards). A board deep link for an unlisted member shows the restricted gate with Request access rather than a plain 404.
