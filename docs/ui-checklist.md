# UI confirmation checklist

A manual review checklist for a human reviewer at **1280px and 390px**, in **English and Japanese**. The automated suite (`e2e/`) covers behavior; this file covers visual and interaction quality.

Check from a production build: `pnpm build`, then `pnpm exec next start -p 4000` against the seeded dev stack, exporting local `DATABASE_URL`, `RUSTFS_ENDPOINT`, `RUSTFS_PUBLIC_ENDPOINT` and `APP_URL=http://localhost:4000` so `.env.production` does not override them. Point `SCREENSHOT_BASE_URL=http://localhost:4000` at that server when capturing all routes. Japanese screenshots need a CJK font such as `fonts-noto-cjk`.

## Language

- [ ] Signed-out pages: English / 日本語 toggle survives a reload.
- [ ] Account → Profile language switches the whole app after a refresh.
- [ ] `<html lang>` is `ja` on Japanese pages.
- [ ] Japanese typography wraps cleanly with no forced uppercase or letter-spacing; buttons do not overflow.
- [ ] Date formats change (`Dec 7` → `12月7日`) in lists and detail pages.

## Public marketing page (`/`)

- [ ] Hero and board carousel: decorative screens are `aria-hidden`, and the carousel has a pause button.
- [ ] Wiki switcher: six tabs, sliding indicator, 12px fade/slide, arrow keys, lazy mount, sideways scroll at 390px, both languages.
- [ ] Plan-to-report switcher: four stages × three demos, same animation, keyboard and phone rules, benefit line with `<mark>` highlights.
- [ ] Self-hosting diagram: three path switches with travelling dot and caption, stacked list on phones, in-page anchors, no signup CTA.
- [ ] Sign-in CTA only (`/login`); signed-in visitors are redirected to `/w`.
- [ ] Copy button has a name and a visible copied state; `/docs/docker` opens with the public header; Contact us is the only `mailto:`.
- [ ] Reduced-motion setting disables slide and height animation.

## Shell, board and navigation

- [ ] Active sprint header shows real name, dates, days left, goal and points; "No active sprint" state reads well.
- [ ] Kanban columns show counts and allow drag between columns.
- [ ] Ticket cards are ~68px with type dot, key, title, labels, blocked badge, priority, points and avatar.
- [ ] Quick filters (assignee, label, type, epic, text) narrow the board.
- [ ] Ticket list has sortable columns, grouping, column visibility and built-in/saved filters.
- [ ] `⌘K` groups tickets, pages and actions; jump actions and `C` create work.
- [ ] Global shortcuts (`C`, `/`, `G` chords, `E`, `M`, `?`, `Esc`) produce no phantom keys.
- [ ] Sidebar shows starred projects/spaces, active state follows the URL, and empty sections are hidden.
- [ ] Notification bell shows unread count, recent items, mark-read and link to inbox.

## Tickets, attachments and meetings

- [ ] Ticket sheet and full page use the same fields and content; inline status/assignee edits, `Esc` closes, drafts survive folding.
- [ ] Person profile shows two columns from `md` and one at 390px; empty, deactivated and long-link cases read well.
- [ ] Description read view has no box or border; pencil Edit on hover/focus (always on touch); empty shows one muted "Add a description" line.
- [ ] Ticket title, description and notes editors have no border, fill or focus ring; text does not move between read and edit.
- [ ] Description editor: selection menu, `+` on empty lines and `/`, formatting, paste/drop images, draft warning, explicit Save, conflict banner, shared prose styles.
- [ ] Attachments: grid, preview, delete, progress/cancel/retry on uploads.
- [ ] Ticket fields are one copy at every width, retain picker and draft state across the `lg` breakpoint, and follow the documented tab order.
- [ ] Comments: no card or border around a comment (the composer has no box either), one-line untouched composer, action row on focus, single-line scrolling format row, draft survives blur, `M` focuses the composer, one-level flat replies, 40px+ controls on touch.
- [ ] Ticket activity: latest 10 entries under `Today` / `Yesterday` / date headings, actor avatar and readable sentence, grouped changes by one person within 5 minutes, paging past 200 events.
- [ ] Meeting forms are pages with skeletons and a discard confirmation; archived meetings and viewers go back to the meeting.
- [ ] Meeting reading view shows title, time-state lozenge, date, time, duration and type; copy invite details works; archive/restore sits under `…`; phone layout moves details under the header.
- [ ] Meeting list groups upcoming by date, hides attendee/progress columns below `sm`, filters on the server, and shows "No matches" with Clear filters.
- [ ] Meetings calendar has Month and Week views, week starting Monday, all 24 hours, overlapping blocks side by side, an All day strip and a now line; phone shows a day list.
- [ ] Meeting attachments: drop zone and list for editors; read-only for viewers and archived meetings; delete asks first.

## Wiki

- [ ] Wiki page header fits one row at 1280px and two rows at 390px with no sideways scroll; `Edit` is the only primary action; a `Draft` chip appears only when a draft exists.
- [ ] Tree is collapsed by default in edit mode; title is borderless; page actions row is sticky with `Publish` on the right; selection menu formats and edits links, and is reachable with `Alt+F10` (arrows move, `Escape` returns); `+`/slash block menu includes panels and images.
- [ ] Edit view matches published view; autosaves a draft; publish, history and restore work; details rows are folded sections with inline forms.
- [ ] Anchored inline comments resolve; `KEY-N` chips show live status and backlinks.

## Account, admin and announcements

- [ ] Profile: name and avatar save with a toast.
- [ ] Security: 2FA setup/confirm, recovery codes, session list and revoke.
- [ ] Notification preferences: per-type in-app/email toggles, daily digest, timezone.
- [ ] System pages: `/no-access`, `/maintenance`, `/500` and not-found states.
- [ ] Admin shell: `admin` section in sidebar, breadcrumbs, loading state.
- [ ] Admin overview: workspace/user counts and newest audit entries with readable labels.
- [ ] Admin users: search, deactivate/reactivate, revoke sessions, reset 2FA; self-deactivate blocked.
- [ ] Admin workspaces: counts, archive/restore confirmation, quota edit dialog.
- [ ] Admin health: DB latency, storage reachability, jobs and record counts.
- [ ] Admin announcements: create/deactivate info/warning/maintenance banners; one non-dismissable `role="status"` strip appears app-wide for signed-in users with tone `info` / `warning` / `maintenance`.

## Installable app

- [ ] Flag icon on teal looks right on the home screen/dock; maskable icon is not clipped on Android.
- [ ] `/offline.html` is centered and readable at 1280px and 390px, with **Try again** visible.
- [ ] Installed shell opens in a standalone window; theme color matches the mobile status bar.
