# 09 — Search, navigation and UI

Users find work in three ways: browsing the persistent workspace shell, pressing `⌘K` for the command palette, or using `/w/[ws]/search` with JQL-like filters. Every search result is permission-checked against the same `can()` rules as page reads.

## Search pipeline

```mermaid
flowchart TB
    Q["Query: 'ENG-42', 'billing bug',<br/>'請求書 status:open'"] --> Parse["lib/search/query.ts<br/>parseSearchQuery()<br/>key: assignee: status: priority: label:<br/>sprint: type: release: component:<br/>parent: due: field_&lt;key&gt;: + quoted phrases"]
    Parse --> Shape{"Main q term?"}
    Shape -- "exact ticket key" --> Redirect["Redirect straight to ticket<br/>(also resolves imported old Jira keys)"]
    Shape -- "text + filters" --> Cond["lib/search/conditions.ts<br/>parsedConditions(): workspace-scoped<br/>name resolution; unknown → sql false"]
    Cond --> Match["lib/search/service.ts globalSearch()"]
    Match --> TSV["generated search_vector @@<br/>to_tsquery('simple', term:*)"]
    Match --> Tri["ILIKE substring fallback<br/>(pg_trgm GIN indexes, Japanese bodies)"]
    Match --> Key["(projects.key, tickets.number)<br/>direct lookup"]
    TSV --> Gate["Workspace + non-archived<br/>+ projectVisibleSql / page ACL"]
    Tri --> Gate
    Key --> Gate
    Gate --> Rank["ticketRankSql: key 4 + title 2<br/>+ body 1 + ts_rank"]
    Rank --> Out["Sort (relevance|updated|created|due|priority)<br/>+ cursor + snippets + highlightTerms"]
```

- Generated stored `search_vector tsvector` columns (`db/migrations/0002_custom_objects.sql`) weight ticket/page titles `A` and body text `B`, with GIN indexes; `pg_trgm` GIN indexes back `ILIKE` fallback that makes Japanese text match.
- `toTerms` caps queries at 8 terms of 40 characters each, joining them as `term:*` with `&`.
- `assertCan("ticket:view")` gates the search; filter values are resolved inside the workspace so a filter cannot probe another tenant, and unknown names resolve to `false` rather than leaking existence.
- Meetings are searched by title, outcomes and action-item labels, and are suppressed when ticket-only JQL filters are present.

## Command palette and keyboard navigation

`⌘K` / `Ctrl+K` opens `CommandCenter` (`components/shell/command-center.tsx`):

```mermaid
sequenceDiagram
    actor U as User
    participant CC as CommandCenter
    participant A as app/actions/search.ts
    participant S as lib/search/service.ts

    U->>CC: ⌘K, /, C, E, or G-chord (1200 ms window)
    Note over CC: Chords: create ticket, edit request,<br/>go to project / board / backlog / wiki...
    U->>CC: type query (150 ms debounce)
    CC->>A: paletteSearchAction()<br/>(sequence guard discards stale responses)
    A->>S: globalSearch(limits 6/6/6,<br/>no counts or snippets)
    S-->>CC: tickets · pages · actions
    CC-->>U: grouped palette with static actions<br/>+ lazy CreateTicketDialog / ShortcutsDialog
```

## Shell, layout and design system

`WorkspaceShell` (`components/shell/workspace-shell.tsx`) is rendered by `app/w/[ws]/layout.tsx`, `app/account/layout.tsx`, `app/admin/layout.tsx` and `app/notes/layout.tsx` so the rail, sidebar, top bar, notification bell and command palette **survive navigation**. `components/shell/nav-items.ts` and `components/shell/project-nav-items.ts` are the single owners of every rail and sidebar entry (label key, icon, group, active rule) — never a string-keyed icon map or first-letter fallback. The top bar sits on `bg-rail`; below it, past one straight divider, a single panel holds the sidenav, context sidebar and content. The desktop-only sidenav (180px; 52px icon strip while a panel is docked) shows one icon-and-label row per global area (Home, Projects, Wiki, Reports, Day plan, AI chat when enabled, Meetings, Notes, Settings), starred projects and the current project under a **Projects** label with their full names (the Projects area row is not active inside a project), and an avatar link to `/account/profile` at the foot. The account sidebar groups Account, Switch workspace and Help with Log out at the bottom; `app/account/layout.tsx` picks the last visited workspace. In a project the context sidebar starts with `ProjectCard` (project full name and icon without a card background, plus one dot per active-sprint day from `lib/sprints/day.ts`); it has no collapse toggle and narrows to a 52px icon strip only while a panel is docked. `PageHeader` + `PageBody` provide a full-width divider and a left-aligned `--page-max-width: 1200px` content box, with `wide` on full-width data pages (board, roadmap, backlog, tickets, sprints, epics, releases, calendar, baselines, reports).

```mermaid
flowchart LR
    subgraph Persistent["AppShell (layout)"]
        Rail["Sidenav (180px)<br/>(global rows, starred and current projects,<br/>avatar → account area)"]
        Sidebar["Sidebar<br/>(ProjectCard / area title,<br/>grouped nav / account / page tree)"]
        Topbar["Topbar<br/>(workspace name, breadcrumb,<br/>search, Create, bell)"]
        Palette["CommandCenter (⌘K)"]
    end
    subgraph Area["Route content"]
        Page["page.tsx<br/>starts with ShellBreadcrumb"]
        Sus["loading.tsx / Suspense<br/>ShellSkeleton / AreaLoading"]
        Dock["ShellDock / ShellFullScreen<br/>(chat, side sheets)"]
    end
    Persistent --> Area
```

| Concern | Rule | Source |
| --- | --- | --- |
| **Warm Paper** | Tokens for light, dark and system themes in `app/globals.css`; components use token classes only (no `dark:` classes or raw hex), 32 px controls, 8 px radius, IBM Plex Sans/Mono + CJK system stack. Color is reserved for status, priority and type | `app/globals.css`, `.claude/skills/design-system/SKILL.md` |
| **Showcase-first** | New UI components start on `/showcase` with static variants and demo data before any route uses them | `app/showcase` |
| **Streaming** | Streaming segments have `loading.tsx` skeletons; layouts wrap lookups in `Suspense` with `ShellSkeleton`; new shell areas are added to `AreaLoading`'s path list | `app/loading.tsx`, `app/w/loading.tsx` |
| **UI primitives** | Hand-maintained shadcn-style components including `ResizeHandle` and `useResizableWidth` | `components/ui/*` |
| **i18n** | `next-intl` with `messages/en.json` and `messages/ja.json`; locale resolution from `userSettings.locale` → `NEXT_LOCALE` → `Accept-Language` → `en`; `pickMessages` slices catalogs by namespace per segment; `scripts/check-i18n.ts` checks parity | `i18n/*`, `messages/*` |
| **PWA** | `app/manifest.ts` uses runtime branding; `public/sw.js` is **installability / offline-shell only**: precaches `/offline.html` and icons, serves `/_next/static/` cache-first, and is network-only for navigations, RSC, actions and API — workspace data is never cached offline | `app/manifest.ts`, `public/sw.js` |

`RootLayout` (`app/layout.tsx`) wires self-hosted `@fontsource` IBM Plex fonts, `NextIntlClientProvider`, `BrandingProvider`, `AnnouncementBanner`, `Toaster`, `ActionErrorGuard` and the production `ServiceWorkerRegister`.

## Next

[10 — Notifications and background jobs](10-notifications-and-jobs.md) covers everything that happens after a write commits.
