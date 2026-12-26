# UI confirmation checklist

This is a manual checklist for a human reviewer working at 1280px and 390px, in **both English and Japanese**. The automated e2e suite (`e2e/`) covers behaviour; this file is for visual and interaction review.

Tick a row only after you have checked it yourself. Japanese screenshots need a CJK font installed (for example `fonts-noto-cjk`).

**Always verify from a production build:** `pnpm build`, then `pnpm exec next start -p 4000` against the seeded dev stack (with local `DATABASE_URL`, `RUSTFS_ENDPOINT`, `RUSTFS_PUBLIC_ENDPOINT` and `APP_URL=http://localhost:4000` exported so `.env.production` does not override them). `pnpm dev` is for editing only — on-demand route compilation is memory-heavy and its dev badge/CSP differ from production. When capturing all routes, point `SCREENSHOT_BASE_URL=http://localhost:4000` at that running production server.

The sections follow the order you would normally review the app: language, public page, the main shell and board, tickets and the wiki, account settings, system admin, the announcement banner, and the installable app.

## Language (English / Japanese)

| Done | Surface             | Notes                                                                                 |
| ---- | ------------------- | ------------------------------------------------------------------------------------- |
| [ ]  | Language switcher   | Signed-out pages: English / 日本語 toggle; choice survives a reload                   |
| [ ]  | Profile language    | Account → Profile saves the language and the whole app switches after a refresh       |
| [ ]  | `<html lang>`       | `ja` when the page is Japanese (screen readers depend on it)                          |
| [ ]  | Japanese typography | Line height, wrapping, no forced uppercase or letter-spacing; buttons do not overflow |
| [ ]  | Date formats        | `Dec 7` becomes `12月7日` in Japanese lists and detail pages                          |

## Public marketing page (`/`)

| Done | Surface                                       | Notes                                                                                                 |
| ---- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [ ]  | Hero and board carousel                       | Signed-out visitor sees the overview; decorative screens are `aria-hidden`; the carousel has a pause button |
| [ ]  | Wiki switcher                                 | Six tabs (Publish safely, History, Write, Live chips, Diagrams, Trust); the indicator slides, the demo fades/slides 12px, the frame animates height; arrow keys work; a demo mounts only when first shown; the tab row scrolls sideways at 390px; English and Japanese |
| [ ]  | Plan-to-report switcher                       | Four stages (Plan, Deliver, Schedule, Report) × three demos each; the pill switcher sits inside the underline one; same animation, keyboard, lazy-mount and phone rules; each tab shows its benefit line with `<mark>` highlights |
| [ ]  | Self-hosting and architecture diagram         | The path switcher lights one path at a time (Open a page, Upload a file, Send email), a dot travels along it, the caption follows the path; phones get the stacked list; anchors scroll within the page; no signup CTA anywhere |
| [ ]  | Sign-in CTA                                   | Only `Sign in` (`/login`); signed-in visitors are redirected to `/w`                                  |
| [ ]  | Run it locally                                | Copy button has a name and a visible copied state; link opens the Markdown guide at `/docs/docker` signed out (with the public header and language switch); Contact us is the only `mailto:` |
| [ ]  | Reduced motion                                | With "reduce motion" on, the switchers swap instantly with no slide or height animation               |

## Board, list and shell

| Done | Surface              | Notes                                                                                        |
| ---- | -------------------- | -------------------------------------------------------------------------------------------- |
| [ ]  | Active sprint header | Real name, dates, days left, goal, points; "No active sprint" state                          |
| [ ]  | Kanban columns       | To do / In progress / Done with counts and drag between columns                              |
| [ ]  | Ticket cards          | ~68px: type dot, key, title, labels, blocked badge, priority, points, avatar                 |
| [ ]  | Quick filters        | Assignee, label, type, epic and text narrow the board                                        |
| [ ]  | Ticket list           | Sortable columns, group by, column visibility, built-in/saved filters                        |
| [ ]  | Command palette      | `⌘K` groups tickets/pages/actions; jump actions and `C` create work                           |
| [ ]  | Global shortcuts     | `C`, `/`, `G` chords (`B`/`I`/`W`/`H`/`D`/`E`/`S`/`R`/`N`), `E`, `M` (comment box), `?`, `Esc`; no phantom keys |
| [ ]  | Sidebar and STARRED  | Starred projects/spaces, active state follows URL, empty section hidden                      |
| [ ]  | Notification bell    | Unread count, recent items, mark read, link to inbox                                         |

## Tickets, attachments and wiki

| Done | Surface                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [ ]  | Ticket sheet and full page       | Same fields and content; status/assignee edited inline; Esc closes; details read as values, empty sections are folded, each section's form is inline (no Add menu), and typed drafts survive folding |
| [ ]  | Person profile                  | `View profile` opens it with no sidebar or rail highlight; two columns from `md`, one at 390px; empty, deactivated and long-link cases read well |
| [ ]  | Description read view           | Plain text with no box, border or footer hint; pencil Edit on hover/focus (always on touch); double click (or `E`) to edit, with a hover hint; empty shows one muted "Add a description" line                                                                                                                                                                                                                                                    |
| [ ]  | Description editor              | Formatting, image paste/drop, draft warning, explicit Save, conflict banner; same prose styles (headings, panels) as the wiki                                                                                                                                                                                                                                                                                      |
| [ ]  | Attachments                     | Grid, preview, delete, progress/cancel/retry on uploads                                                                                                                                                                                                                                                                                                                                                            |
| [ ]  | Meeting form pages              | New and edit are pages (no dialog) with skeletons; Cancel asks before discarding any edited field; archived meetings and viewers go back to the meeting                                                                                                                                                                                                                                                            |
| [ ]  | Meeting reading view            | Header shows title, time-state lozenge (Upcoming, Today, Past, Archived), date, time and duration, type; Join is named after the provider and opens in a new tab; Copy invite details copies title, time, place and link; archive and restore sit under the `…` menu; outcomes read as text with an Edit button for editors only; on a phone the attendees and details card sit under the header, above the agenda |
| [ ]  | Meeting list                    | Upcoming grouped Today, Tomorrow, then dates; past behind Load more; whole row is one link (≥44px); search and type chips filter on the server and survive Load more; clearing the active chip clears it; no results shows No matches with Clear filters, not the first-run empty state; attendees and progress hide below `sm`; times follow the saved time zone                                                  |
| [ ]  | Meetings calendar               | Rail Meetings opens it in Month view; Month and Week pills; Week shows 7 day columns (Monday first) and all 24 hours, blocks sized by duration with overlaps side by side, an All day strip, a now line, and opens near the current time; prev/next/Today step a week or month; filters persist in both views; a phone shows a day list; works in English and Japanese                                             |
| [ ]  | Meeting attachments             | Card on the meeting page: drop zone and list for editors; viewers and archived meetings only see and download files; delete asks first; the create form says files come after saving                                                                                                                                                                                                                               |
| [ ]  | Wiki page header                | One row at 1280px: title, `Edited by <name>`, relative time (exact time on hover), views, version badge and a `Draft` chip only when a draft exists, then the actions, all the same height (28px; 32px on phones); `Edit` is the only primary; at 390px exactly two rows (title + actions, then the details) with no sideways scroll; the full-width button is desktop only; English and Japanese both fit |
| [ ]  | Comments                        | No box around any comment (no card, border, ring or shadow; only the composer is framed); the composer has no avatar and its field spans the full width; an untouched composer is one line with no button row, focusing or typing in it shows the action row with a visible `Cancel`, the formatting row opens above the text on one line that scrolls sideways (never wraps), a draft survives blur, and `M` outside a text field focuses it (also from the Activity tab); ticket and wiki composers behave the same; avatar 28px on roots and 20px on replies; muted meta line with `<time>`; actions sit under the text as `Reply` / `React` / `⋯` (never a floating toolbar); one-level flat replies with latest-2 preview, expand and paging; permalink tint fades out; resolved wiki threads collapse behind Show thread; 40px+ controls on touch; same look on ticket and wiki at 1280px and 390px, English and Japanese |
| [ ]  | Ticket fields                    | One copy of the fields at every width (no doubled pickers when resizing, an open picker or a half-typed field keeps its state across the `lg` breakpoint); below 1024px status, assignee and priority sit as a wrapping row under the title, then the description and discussion, then `Details` with the remaining fields; from 1024px all fields form one right-hand column with a single `Details` heading and one left border running its full height; tabbing goes title, status, assignee, priority, description, discussion, remaining fields at both widths; English and Japanese |
| [ ]  | Ticket activity                  | Activity tab opens to the latest 10 entries under `Today` / `Yesterday` / date headings, never one flat list; each row is the actor's avatar on the left, one sentence with the name in bold (`Rafi changed Priority  Medium → High`) and the time on the right, relative for the last 7 days with the exact date and time in the tooltip; no per-kind icons; several changes by one person within 5 minutes are one entry with a bullet list showing the first 3 and `+N more`; sprint, release, component, parent, label and person names are real names (no `Someone`, no ids, no raw event type); worklogs read `logged 1h 30m`; a description edit says `edited the description` with no text; `Show N older` adds 20 at a time and, past the loaded 200 events, loads the next page from the server (a failure shows an inline message and keeps the button); an ticket with only its creation shows one line, no heading or empty timeline; `Show N older` and `+N more` are 44px on touch; same look in the side sheet at 1280px and 390px, English and Japanese |
| [ ]  | Wiki tree and editor            | Tree collapsed by default in edit mode (toggle reopens it); borderless title; sticky toolbar with Publish right; `+`/slash block menu incl. panels; edit view matches published view; autosave draft, publish, history/restore; details rows (labels, related tickets, attachments, backlinks) are folded sections with inline forms |
| [ ]  | Inline comments and ticket chips | Anchored comments resolve; `KEY-N` chips show live status and backlinks                                                                                                                                                                                                                                                                                                                                            |

## Account and notifications

| Done | Surface                  | Notes                                                      |
| ---- | ------------------------ | ---------------------------------------------------------- |
| [ ]  | Profile                  | Name and avatar save with a toast                          |
| [ ]  | Security                 | 2FA setup/confirm, recovery codes, session list and revoke |
| [ ]  | Notification preferences | Per-type in-app/email toggles, daily digest, timezone      |
| [ ]  | System pages             | `/no-access`, `/maintenance`, `/500` and not-found states  |

## System admin (`/admin/*`)

| Done | Surface       | Notes                                                                              |
| ---- | ------------- | ---------------------------------------------------------------------------------- |
| [ ]  | Admin shell   | Admin section in the sidebar, breadcrumbs and loading state                        |
| [ ]  | Overview      | Workspace/user counts and newest audit entries with readable labels                |
| [ ]  | Users         | Search, deactivate/reactivate, revoke sessions, reset 2FA; self-deactivate blocked |
| [ ]  | Workspaces    | Counts, archive/restore confirmation, quota edit dialog                            |
| [ ]  | Health        | DB latency, storage reachability, jobs and record counts                           |
| [ ]  | Announcements | Create/deactivate info/warning/maintenance banners; strip appears app-wide         |
| [ ]  | Audit         | Actor and readable action labels; newest first                                     |

## Announcement banner

| Done | Surface  | Notes                                                                         |
| ---- | -------- | ----------------------------------------------------------------------------- |
| [ ]  | Tone     | `info` = primary-subtle, `warning` = danger-subtle, `maintenance` = muted     |
| [ ]  | Behavior | One non-dismissable `role="status"` strip above the app, signed-in users only |

## Installable app

| Done | Surface         | Notes                                                                                          |
| ---- | --------------- | ---------------------------------------------------------------------------------------------- |
| [ ]  | App icon        | Flag icon on teal looks right on the home screen/dock; maskable icon is not clipped on Android |
| [ ]  | Offline page    | `/offline.html` is centered and readable at 1280px and 390px; **Try again** is visible         |
| [ ]  | Installed shell | Opens in a standalone window; theme color (teal) matches the status bar on mobile              |
