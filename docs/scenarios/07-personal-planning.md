# 07 — A day in personal planning

**Duration:** ~5 minutes · **Type:** Personal productivity life cycle · **Roles:** workspace member

## The story

One person starts their morning in the Day plan, pulls work in from tickets and to-dos, keeps a private note beside it, triages notifications, and checks their personal calendar feed — while their team sees only what they choose to share.

## Before you record

1. Start from the base seed (`pnpm seed`); sign in as `member@example.test`.
2. Have a couple of tickets in `DEMO` assigned to `Demo Member`.
3. Have 2–3 unread notifications (mention or assignment) in the bell.

## Scene 1: Morning plan and timers (0:00–1:15)

**Screen:** Day plan (`/w/demo/day-plan`).

**Do**
1. Add items by searching tickets, pages and comments in the add box (there are no free-text personal day-plan items — typed personal tasks live in **To-dos**); show yesterday's unfinished banner and carry items over with **Move to today**.
2. Press **Start** on one item and show the timer running; stop it and show the duration/session.
3. Write a short note on the item and mark it done; show the daily report building itself.

**Say:** "The day plan combines personal tasks and ticket work in one list, times the active item, and writes the daily report from what actually happened."

## Scene 2: To-dos from anywhere (1:15–2:00)

**Screen:** Tickets → To-do list.

**Do**
1. On a ticket, use **Add to to-do**; show the toast's **Edit** link and the new to-do with a link back to the ticket.
2. Open `/w/demo/todos`, edit the item, mark it done and reopen it.
3. Add a typed item from the rail shortcut and delete it.

**Say:** "To-dos are private to you in this workspace, but keep a live link back to the ticket or page they came from."

## Scene 3: Team view and privacy (2:00–2:45)

**Screen:** Team view (`/w/demo/team-now`).

**Do**
1. Show teammates' day timelines with timed work visible.
2. Hide one of your own items and confirm it stays visible to you but not in the team view.

**Say:** "The team view gives shared visibility for standup, while hidden items stay private."

## Scene 4: Private notes (2:45–3:45)

**Screen:** Notes (`/notes`).

**Do**
1. Create a note titled `Sprint retro thoughts`; type a heading, a bulleted list and a link using the borderless editor.
2. Show the left list with title, first few lines and date; drag a row's grip to reorder and reload to confirm order persists.
3. Try inserting an image or pasting a local file — show uploads are not offered/ignored; search your notes.
4. Edit, then delete with confirmation.

**Say:** "Notes are mine alone, outside every workspace, with wiki formatting but no uploads or sharing. Drag to reorder and the order sticks."

## Scene 5: Notification inbox and digest (3:45–4:30)

**Screen:** Bell → Inbox → Account notifications.

**Do**
1. Snooze one notification and archive another; reload to confirm both persist.
2. Switch to the **Mentions** tab and mark all read; show the count refresh (new notifications arrive live via SSE; marking read refreshes the count).
3. Enable the daily digest in Account → Notifications (sent at 08:00 in your timezone) and set the timezone itself in Account → **Profile**.

**Say:** "The inbox keeps the noise manageable with snooze, archive and tabs; new arrivals push live over SSE, while read-state changes refresh the count. Digest time follows the timezone on your Profile."

## Scene 6: Calendar feed and install (4:30–5:00)

**Screen:** Account → Notifications → `.ics` feed; browser install prompt.

**Do**
1. Copy the personal calendar feed URL and show due work plus attended meetings in a calendar app (or show the URL/token).
2. Show the browser's install prompt (there is no in-app install button) and the static offline page; confirm workspace data is not cached offline.

**Say:** "Due dates, sprint boundaries and attended meetings follow you into your own calendar, and the installed app stays online-only so private data never sits on the device."

## Expected results

- Day plan timer records a work session; daily report reflects completed work.
- To-do links back to its source ticket; notes have no upload controls and drag order persists.
- Team view hides personal hidden items; notification snooze/archive/digest settings persist.
- `.ics` feed serves due work and attended meetings only for a valid token.

## Feature combinations exercised

Day plan & timers · daily report · to-dos & source links · team view privacy · private notes & drag ordering · text-only editor capabilities · notification inbox & SSE · email digest · `.ics` feed · PWA.

## Known errors / corrections (QA 2026-12-28)

- No app bugs found; the script overstated three things. Day plan has **no free-text personal items** (sources are tickets, pages, comments and meetings; typed tasks belong in To-dos, and carryover is manual via **Move to today**). SSE pushes *new* notifications live — marking read refreshes the bell via `router.refresh()`. The **Timezone** field is on Account → Profile, while the digest toggle is on Account → Notifications. There is also no in-app install button; installation uses the browser prompt.
