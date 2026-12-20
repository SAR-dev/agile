---

name: design-system
description: The "Warm Paper" design system for the Jira + wiki app (tokens, density, shadcn component rules, app shell, board and issue patterns). Use this skill whenever you build or change any screen, page, component, dialog, form, table or style in this repository, add a shadcn component, touch globals.css, or choose a color, size, font, radius or icon, even for small UI edits, so every page looks like the same product.
---

# Design system: Warm Paper

Warm Paper is the only visual system: this skill wins on color, font, radius and density. Reference screens: the Board at `/w/[ws]/p/[key]/board` and the section demos on `/showcase`. Change a component on `/showcase` first, then use it in pages.

## Principles

- Light only. Never write `dark:` classes and never add a `.dark` block.
- Warm paper neutrals; color is for status, priority, type, and the single primary action. Everything else is a neutral.
- Dense but breathable: 13px text, 28-32px controls, 8px radius, borders over shadows (shadows only on floating layers: popover, menu, dialog, toast).
- Keyboard first: visible focus ring, shortcut hints in mono (`⌘K`, `C`, `G B`).
- Pages are built from existing components. If something is missing, add it to `components/ui` and to `/showcase` before using it in a page.

## Tokens (all live in `app/globals.css`; use token classes, never raw hex)

| Use                          | Class                                                                     | Value                                               |
| ---------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| Page background              | `bg-background`                                                           | `#FBFAF7`                                           |
| Cards, inputs, popovers      | `bg-card`, `bg-popover`                                                   | `#FFFFFF`                                           |
| Sidebar, column/section fill | `bg-sidebar`, `bg-muted`                                                  | `#F7F4EE`                                           |
| Rail, hover, secondary       | `bg-rail`, `bg-accent`, `bg-secondary`                                    | `#F1EDE5`                                           |
| Borders                      | `border-border` / `border-border-strong`                                  | `#E3DDD0` / `#D3CBBB`                               |
| Text / muted text            | `text-foreground` / `text-muted-foreground`                               | `#2B2622` / `#6F655B`                               |
| Primary (teal)               | `bg-primary`, hover `bg-primary-strong`                                   | `#0F766E` / `#0B5F58`                               |
| Selected nav, subtle button  | `bg-primary-subtle text-primary-strong`                                   | `#E6F2F0`                                           |
| Danger                       | `bg-destructive`, `text-destructive`                                      | `#C9372C`                                           |
| Status                       | `status-todo-*`, `status-progress-*`, `status-done-*` (`bg`, `fg`, `bar`) | gray / blue / green                                 |
| Priority                     | `text-priority-high`, `-medium`, `-low`                                   | red / amber / muted                                 |
| Issue type dot               | `bg-type-story`, `-bug`, `-task`, `-epic`                                 | teal / red / blue / purple                          |
| Rail icon, neutral lozenge   | `text-rail-foreground`, `text-neutral-strong`                             | `#6B6157` / `#5C5249`                               |
| Danger lozenge               | `bg-danger-subtle text-danger-strong`                                     | `#FBE4E1` / `#9B2A20`                               |
| Highlighted phrase (landing) | `bg-highlight` via `<mark>` in message strings (`RICH` helper)            | `#FBEBA4`                                           |
| Avatar tints                 | `bg-avatar-1` to `bg-avatar-6` (`UserAvatar` hashes the user id)          | soft amber / mint / blue / pink / lilac             |
| Panel kinds                  | `--panel-{info,note,success,warning,error}-{bg,border,fg}`                | blue / amber / green / orange / red, glyph + colour |

Adding a token: define the CSS variable in `:root`, expose it in `@theme inline`, add a row above. Do not add colors inside components.

## Type

- Fonts: IBM Plex Sans (UI) and IBM Plex Mono (issue keys, shortcuts, code), self-hosted via `@fontsource` imported in `app/layout.tsx`. Do not add Google Fonts or `next/font/google` (the build must work offline).
- Japanese: IBM Plex has no Japanese glyphs, so `--font-sans` in `app/globals.css` appends a system CJK stack (`Hiragino Sans`, `Yu Gothic UI`, `Noto Sans JP`, Meiryo). No Japanese web font is bundled. `:lang(ja)` rules give body text a looser line height, `overflow-wrap: anywhere`, and cancel uppercase/letter-spacing utilities. Check both languages at 1280px and 390px; Japanese changes line breaks and button widths.
- `html` stays 16px so spacing utilities are true pixels (`h-8` = 32px). Text sizes are remapped: `text-xs` 12 (meta), `text-sm` 13 (body, default), `text-base` 14, `text-lg` 16, `text-xl` 20, `text-2xl` 22. Labels are `text-[11px]`.
- Weights: 400 body, 500 controls and buttons, 600 headings and active nav. Headings: page title `text-2xl`, section `text-lg`, panel `text-base`.
- Issue keys: always `<IssueKey>` (mono, muted), which uses `formatIssueKey()`.

## Size and spacing

- Controls: `h-8` (32px) default, `h-7` (28px) small; sidebar items 30px; table rows `h-8`; command items `h-8`.
- Radius: controls and cards `rounded-lg` (8px), menu items and small chips `rounded-md` (6px), lozenges and filter chips `rounded-full`, dialogs `rounded-xl` (12px).
- Spacing steps: 2, 4, 8, 12, 16, 20, 24 (`gap-0.5` to `p-6`). Page padding `p-5`. Board column gap 16, card gap 10.
- Icons: `lucide-react`, `size-4` (16px), stroke 1.5 (rail) or 2 (priority).

## Components (`components/ui`, shadcn-style, hand-maintained)

button (variants `default`, `secondary`, `subtle`, `ghost`, `destructive`, `link`; sizes `default`, `sm`, `lg`, `icon`, `icon-sm`), input and textarea, label, select, checkbox, separator, avatar (`UserAvatar` picks a soft tint from the user id), tooltip, popover, dialog, sheet (right panel at 60% for the issue panel), dropdown-menu, tabs (underline), table (dense), command (palette), sonner (toasts), skeleton, lozenge (`Lozenge`, `StatusLozenge`), issue-meta (`PriorityIcon`, `TypeDot`, `IssueKey`), empty-state.
Brand and project marks: `BrandLogo` (`components/system/branding.tsx`, never hard-code `/logo.svg`) and `ProjectIcon` (`components/projects/project-icon.tsx`).
Auth primitives: `otp-input` (`OtpInput`), `resend-button` (`ResendButton`), `stepper` (`Stepper`), `copy-button` (`CopyButton`).
Feature pieces: `components/issues/issue-card.tsx` (board card); `components/auth/` (`AuthLayout`, `AuthCard`, `TwoFactorStepper`, `QrCodeBox`, `RecoveryCodes`, `SessionsTable`/`SessionRow`, `AvatarUploader`). Shell: `components/shell/app-shell.tsx` (`Rail`, `Sidebar`, `Topbar`, `AppShell`), `components/shell/nav-items.ts` (rail and sidebar item definitions), `components/shell/workspace-shell.tsx` (`WorkspaceShell`, `ShellBreadcrumb`), `components/shell/nav-progress.tsx` (`NavProgress`). System: `components/system/info-box.tsx` (`InfoBox`, `ReadOnlyNotice`) for the muted read-only and scope notice.

Rules:

- The shadcn registry is not reachable from the agent sandbox. When adding a component, write it by hand in the same style (`data-slot`, `cn()`, Radix via the `radix-ui` package) or run `pnpm dlx shadcn@latest add <name>` on a machine with network access, then retune it to this skill (radius, heights, tokens, no `dark:`). Never leave a stock shadcn component with its default 36px height or `text-sm` assumptions unchecked.
- No `animate-in` or other plugin classes unless `tw-animate-css` is added (it is not installed). Keep motion to color transitions and the occasional `animate-pulse` skeleton.
- Every icon-only button has `aria-label`. Type, status, and priority are never color-only: pair them with a label, key, or `aria-label`.
- Use real `<button>`, `<a>`, and `<label>`; no clickable divs except the board card, which must also be reachable by keyboard when it becomes interactive (add `role="button"`, `tabIndex=0`, Enter handler).

## App shell

52px light rail (`bg-rail`): workspace tile (primary, named after the workspace), Workspaces, Home (also active on the dashboard), Projects, Wiki, Notifications (red dot when unread), Search, Settings, account avatar at the bottom; icons `strokeWidth` 1.5. In admin the rail is Your workspaces + System admin; with no workspace (guest or none yet) it has no workspace links. 220px sidebar (`bg-sidebar`): area title with mono key, nav items 30px with an icon at every width (collapses to a 52px icon strip from 768px, with the label in `sr-only` and `title`), active item `bg-primary-subtle` + 600 weight, `STARRED` label at 11px. Rail and sidebar entries are defined once in `components/shell/nav-items.ts` (`railItems`, `sidebarFor`): each item carries its `icon`, so add new entries there, never a string-keyed icon map and never a first-letter fallback. 44px top bar: breadcrumb (last part 600), search button opening the command palette, primary `+ Create`, bell, sign out. Under 768px the sidebar is hidden (`hidden md:flex`) and `MobileNav` shows its items plus starred entries as scrolling tabs, each with the same icon as the sidebar; the board scrolls horizontally.

The shell is rendered once by `app/w/[ws]/layout.tsx`, `app/account/layout.tsx` and `app/admin/layout.tsx` through `WorkspaceShell`, so the rail, sidebar, top bar, bell and command palette survive navigation. Admin pages use the `admin` section with Overview/Users/Workspaces/Activity/Health/Audit/Announcements/Image processing.

## Navigation and loading

- **Pages are content only.** Never render a frame inside a page: start it with `<ShellBreadcrumb items={[workspace.name, project.key, "Board"]} />` and put the content in its own `p-5` wrapper. Section, project key, space key and settings item are derived from the URL in `components/shell/shell-nav.ts`; the breadcrumb carries what the URL cannot know (page, sprint and space titles).
- **Links, not loads.** Navigate with `<Link>` (the shell's nav items already are). Never a raw `<a href>` and never `router.push` for plain navigation — a full document load remounts the shell. Nav links mount `NavProgress`, the 2px top bar shown while that route is pending.
- **`not-found.tsx` lives in the workspace and account segments** (shell-preserving). Login, auth, invite, docs and showcase intentionally have no local error/not-found boundary: failures there use the root navbar + 500 page by design.
- **Every streaming segment has `loading.tsx`.** Build it from `components/system/skeleton-variants.tsx` inside the standard page wrapper, with `aria-busy` and an `sr-only` "Loading…". It sits inside the shell, so only the page area is replaced. The layouts that render the shell wrap their lookups in `Suspense` with `ShellSkeleton` as the fallback, because a `loading.tsx` never covers its own segment's layout: any new shell layout needs the same wrapper or a first load shows no nav.
- **Overlay motion is CSS only.** Dialog, sheet, popover, dropdown and tooltip use `overlay-in` / `overlay-out` (120ms fade) and side sheets use `sheet-in` / `sheet-out`; the keyframes and `@utility` rules live in `app/globals.css`. No `animate-in` classes (the plugin is not installed) and nothing longer than 120ms.
- **Lightbox is the dark exception.** The shared image `Lightbox` (attachments, comments, descriptions) is full-viewport on a `bg-foreground` token backdrop with a top bar (name, counter, meta), fit/zoom controls, click-to-zoom drag-pan, side arrows and download-original. Dark only via tokens — never `dark:` classes or raw hex — because photos need a neutral surround; everything else stays Warm Paper light.
- **Reduced motion wins.** `app/globals.css` ends with a `prefers-reduced-motion` block that neutralises every animation and transition; keep new motion inside those utilities so it is covered.
- **Page geometry.** Page padding is `p-5`. List and form pages use `mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5`; workspace settings forms use `max-w-4xl`; board, backlog, issue detail and the wiki reading views run full width. Card padding: `p-4` for a section card with a heading, `p-3` for compact tiles (stat tile, mini card), `p-2` for a dense list inside a card.
- **Empty, loading, error:** one `EmptyState` per empty section (a popover or palette result list may stay plain text), `Spinner` plus text for an inline wait, and a shared `InfoBox` for read-only and scope notices — do not hand-write the muted box.

## Patterns

- **Page header:** title `text-2xl font-semibold`, meta in muted text on the same baseline, actions right-aligned (`Button variant="secondary"`).
- **Filter bar:** an `Input` plus `rounded-full` secondary buttons as chips.
- **Board column:** a 3px top border in the status `bar` color, name (600), count and points in muted text, cards 10px apart, dashed `+ Create` button at the bottom, no column background.
- **Issue card:** about 68px; title max two lines; row of type dot, key, epic lozenge, optional Blocked lozenge, then priority icon, points, assignee avatar.
- **List/table:** `Table` with 11px header labels, 32px rows, hairline separators, hover `bg-accent/60`.
- **Issue panel:** `Sheet` at 60% width; left content, right field list.
- **Time-state lozenge and grouped list row (meetings):** a meeting's state reads as a `Lozenge` (Upcoming `todo`, Today `progress`, Past and Archived `neutral`) next to the title. A meeting list row is one `<Link>` at least 44px high: time column, truncating title, type lozenge, then small muted icons (live link, files), an overlapping avatar stack with `+N`, and a 4px action-item progress bar with `done/total`; avatars and the bar hide below `sm`. Upcoming rows sit under quiet uppercase day headings (Today, Tomorrow, then the date). Filters are pill buttons with `aria-pressed`; an active pill uses `bg-primary-subtle text-primary-strong`.
- **People picker card (meetings):** `MeetingAttendeesCard` is a card, not chips in an input: a 32px search box on top opens a `Popover` result list (checkmark = already added, picking toggles and keeps the list open), and the people added are listed beneath with a remove button and a count. Forms that pair fields with such a card (`MeetingForm`) lay themselves out from their own width with a container query (`@container` on the form, `@3xl:` for two columns), so the same form is one column in a dialog or on a phone.
- **Forms:** label above field (`text-xs font-medium`), inline error text in `text-destructive text-xs`, single primary button right-aligned in the footer.
- **Progressive disclosure (issue and wiki pages):** read mode is the default - values are text, chips and lozenges, never bordered inputs. Empty sections and unset fields are hidden (required custom fields excepted). Long lists show a count and at most 3 rows; people lists show a count only. Sections live in one `CollapsibleSectionGroup` divided list: each `CollapsibleSection` starts folded, opens when it has values, keeps its body mounted while folded (typed drafts survive), and carries the section's own inline form - there is no page-level Add menu. The rest of the `components/disclosure/` kit: `EditableValue` (read value + hover/focus pencil + the existing picker), `CountPopover` (a count that opens the full people list), `SummaryList` (first N + `+N more`) and `CollapsedComposer` (one-line trigger that expands to the real composer). Fold state is per visit and never persisted. Show by exception: failing checks, open blockers and overdue dates stay visible even when their list is collapsed. Every reveal must work on tap and keyboard, not just hover.
- **Auth pages:** `AuthLayout` (top nav with the language switcher; the card's app tile is hidden inside it) + one `AuthCard` (380px max, `rounded-xl`, border, no shadow): app tile and name, `text-2xl` title as the only `h1`, description, form, footer note. No signup or "Create account" link. The OTP boxes are 40px tall (`h-10`, mono `text-xl`), the one deliberate exception to the 32px control height, because the code is the page's only task. Code errors use a generic message in `text-destructive text-xs` with `role="alert"`; the countdown lives in `ResendButton`.
- **Two-factor wizard:** `TwoFactorStepper` (Scan, Confirm, Save codes), then `QrCodeBox` (white box; setup key with copy), `OtpInput`, `RecoveryCodes` (copy and download, shown once) plus an "I have saved my recovery codes" checkbox that enables Done.
- **Marketing page (`/`, `components/marketing/landing-page.tsx`):** the one place that is not dense app UI. Same tokens, fonts and components, but a 1120px container, the hero headline at 32px (mobile) / 48px, section titles at 20px / 28px, and `py-12` / `py-16` section rhythm. Sections are separated by hairline borders and alternate `bg-background` and `bg-muted`. The hero's primary call to action is `Run it locally` (`#run-locally`); `Sign in` (`/login`) stays in the header and footer; never add signup. The last section, "Run it locally" (`RunLocally` in `sections.tsx`), shows a copyable command (`command-block.tsx`, strings from `run-commands.ts`) and links to the public docs page `/docs/docker`; there is no email-to-request-access path. The hero board sketch is decorative and never animates by itself; it shows six workflow steps and scrolls sideways by drag, touch or arrow keys with the scrollbar hidden (`hero-board.tsx`, data in `sample-sprint.ts`). This page is the one approved exception to "review on `/showcase`" — it has no showcase demo. The page runs, in order of importance: hero, "at a glance" strip (`Glance`, three facts), issues and sprints (`Features` bento of board, search, backlog, burndown and triage (no card alone on a row from `md` up except the board), eight chips and an "also included" line), `Plan`, `Meetings` and `Guardrails` (action items to issues and dev links; blocking rules with a recorded override), a compact keyboard band, then wiki, AI, security, platform, migration, self-hosting and branding (`highlights.tsx`: facts beside one sketch), and run locally, alternating `bg-background` and `bg-muted`. All graphics live in `components/marketing/feature-graphics.tsx`, are `aria-hidden`, use only tokens and existing components (`TypeDot`, `IssueKey`, `UserAvatar`, `Lozenge`, `Kbd`) and no visible sentences (demo literals live in constants, labels go through `t()`). Marketing graphics below the hero are the one approved place for motion longer than 120ms, using `motion/react` through `components/marketing/motion.tsx`: large graphics play once, one at a time (`useStory`: the one nearest the middle of the screen plays, rests on its finished state, and replays after leaving the screen or on hover), never under reduced motion, and the page offers the `PauseButton` while something plays. Chips and charts are still, with at most a hover response written with `motion-safe:` so it never runs under reduced motion. The keyboard section (`keyboard.tsx`) reacts to real key presses while on screen. Card moves use `layout` / `layoutId`, never hard-coded offsets. No section fade-ins. Keep feature titles to a few words and descriptions to one short line in both `en.json` and `ja.json`. Key phrases are highlighted by wrapping them in `<mark>…</mark>` inside the message string and rendering with `t.rich(key, RICH)` (`highlight.tsx`); highlight a phrase or two per sentence at most, never in headings or chip text, and mark the matching phrase in `ja.json`.
- **Admin pages (`/admin/*`):** rendered by `app/admin/layout.tsx` inside the shell with the `admin` section (sidebar: Overview, Users, Workspaces, Activity, Health, Audit log, Announcements, Image processing). Lists are `Table` inside a `rounded-lg border bg-card` wrapper, with one primary row action as a `Button size="sm"` and the rest in a `MoreHorizontal` `DropdownMenu`. Actions that lock people out or remove credentials (archive, revoke sessions, reset 2FA) use `AlertDialog`; reversible ones act directly with a toast. Stats use `StatTile`; service state uses `Lozenge` plus a word. User and workspace rows are `h-12` because they carry a two-line cell.
- **Announcement banner:** a full-width `role="status"` strip above the app, client-fetched from `/api/announcements/active` for signed-in users, with info/warning/maintenance tones (`bg-primary-subtle`, `bg-danger-subtle`, `bg-muted`) and an optional end time. Never add a second banner or a dismiss action.
- **Editors:** every TipTap surface shares one extension list, and a surface only shows what its host supports. Pass a preset (`full` for wiki pages/templates, descriptions and the create dialog; `comment` for comments) plus capabilities (`upload`, `searchIssues`, `searchMembers`, `fetchLinkEmbed`, `ai`) and let the toolbar, slash menu and insert list read them through `featureEnabled` (`components/wiki/editor/capabilities.ts`) instead of testing callbacks one by one. A missing capability hides the control; it is never a dead button. The template editor is the full preset with no attachment parent, so upload- and issue-dependent inserts disappear. Comments stay light (no headings, tables, panels, task lists or media blocks) but use the same shared nodes the server validator allows.
- **Toasts:** `toast.success/error` from `sonner`, with an Undo action where the change can be reverted.

## Before you finish a UI task

1. Uses only token classes and existing components; no raw hex, no `dark:`.
2. Heights, radius, and font sizes match the numbers above.
3. Added or changed components appear on `/showcase`. Foundation components are shown as static variants in `app/showcase/variant-demos.tsx` (every variant, size and state, no controls): demo data only, strings under `showcase.variants` in both languages. Show each component once; extend its row instead of adding a second demo.
4. Run `pnpm biome check --write .`, `pnpm tsc --noEmit`, `pnpm build`; look at the page in a browser at 1280px and 390px when layout changed.
5. Update this skill if you introduced a new pattern or token.
