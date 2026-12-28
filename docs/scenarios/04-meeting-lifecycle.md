# 04 — Meeting to action item

**Duration:** ~5 minutes · **Type:** Meeting & follow-through life cycle · **Roles:** workspace member

## The story

A team runs a weekly sync with a wiki agenda, invites attendees, records outcomes, turns an action item into a real ticket, attaches a file, and follows it on the calendar.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`.
2. (No agenda page to pre-create — the form's **Agenda space** auto-creates one titled after the meeting.)
3. Ensure `member@example.test` is a workspace member.

## Scene 1: Schedule the meeting (0:00–1:00)

**Screen:** Meetings → New meeting (a full page, not a dialog).

**Do**
1. Title it `Signup weekly sync`; Date = today and set a **Start time** (blank means all-day — the timed calendar block and Join button need it); Duration 30 min; Kind = pick a listed value (Standup/Planning/Retro/Review/Other); Location = `Video call`; **Live meeting link** = e.g. `https://meet.google.com/...` (this enables the provider-named Join button).
2. Choose **Agenda space** = Documentation (DOCS); on save, an agenda page titled `Signup weekly sync` is created for you.
3. Add `Demo Owner` and `Demo Member` as attendees.
4. Show the form note "You can attach files once the meeting is saved", create the meeting, then upload a short `agenda.pdf` from the saved meeting's Attachments card.

**Say:** "Meetings link an auto-created wiki agenda page, attendees and files to one dated record, so the context is ready before the call starts."

## Scene 2: Meeting reading view (1:00–2:00)

**Screen:** Meeting page.

**Do**
1. Show the **Today** lozenge, date, time, duration, type and **Join** button named after the provider.
2. Click **Copy invite details** and show the title, time, place and link copied.
3. On a phone viewport, show the attendees/details card moves below the header above the agenda.

**Say:** "Everything needed to join sits in the header; on a phone the details move above the agenda so nothing is buried."

## Scene 3: Outcomes and action items (2:00–3:15)

**Screen:** Meeting page → Outcomes and action items.

**Do**
1. Add a bullet list of outcomes and save.
2. Add an action item: `Draft verification email template`, assigned to `Demo Member`.
3. Click **Create ticket** on that action item (that is its label); if the meeting is untagged, first set **Create tickets in** = Demo Project (DEMO) or the button stays disabled, then show the new ticket key.
4. Open the ticket and show its link back to the meeting.

**Say:** "Decisions and action items don't die in the meeting notes — one click turns an item into a tracked ticket with an assignee."

## Scene 4: Calendar and list (3:15–4:15)

**Screen:** Meetings → Calendar, then list.

**Do**
1. From the rail **Meetings**, open the Month view; switch to Week view and show the 7 day columns and the meeting block sized by duration.
2. Filter by title and show the filter survives switching views.
3. Return to the meeting list and show upcoming grouped by Today / Tomorrow / dates.

**Say:** "Month and Week views share the same filters, so you can jump from a day to a time slot without losing your place."

## Scene 5: Archive and restore (4:15–5:00)

**Screen:** Meeting page → `…` menu.

**Do**
1. Archive the meeting; show the **Archived** lozenge and that its edit page is no longer reachable.
2. Restore it from the archive view and show editing works again.

**Say:** "Archived meetings disappear from everyday lists but stay in history, and can be restored."

## Expected results

- Meeting page carries the auto-created agenda page, attendees, attachments, outcomes and action items.
- Action item converts (button labelled **Create ticket**) to a `DEMO-*` ticket linked back to the meeting.
- Calendar Month/Week and list share filters; archive removes the edit route and shows Archived state.

## Feature combinations exercised

Meetings · wiki agenda · attendees · attachments · outcomes · action items → tickets · calendar Month/Week · filters · archive/restore.

## Known errors / corrections (QA 2026-12-28)

- No app bugs found; the script invented controls that do not exist. There is **no agenda-page picker** (choose an Agenda *space*; the page is auto-created), **no "Video call" meeting type** (Kind is Standup/Planning/Retro/Review/Other, plus separate Location and Live-meeting-link fields), **no upload control on the create form** (files attach after saving), and the convert button is labelled **Create ticket** with a project picker only for untagged meetings. The Join button and timed calendar block require a Start time and a provider link. Steps above have been corrected.
