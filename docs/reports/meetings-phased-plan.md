# Meetings: phased plan to replace Outlook calendar

Final plan · 2 January 2027 · Based on the `develop` branch

## Goal

Teams schedule meetings and book places in the app, without needing Outlook calendar. Room clashes, repeating meetings and colleagues' schedules all matter, so phases 1 to 3 are all in scope. They are built in that order because series bookings rely on the room clash check.

## Where meetings stand today

The app already has a meeting list, month and week calendars, agenda wiki pages, attendees, outcomes, action items, reminders and a personal calendar feed. The main gaps:

- Location is free text, and nothing stops two meetings using the same room.
- There are no repeating meetings, only a manual "Create next".
- Meetings store no time zone.
- Attendees cannot accept or decline, and must be workspace members.
- You cannot open or filter by another member's calendar.
- There is no leave data.
- Every workspace member can see and edit every meeting.
- The calendar feed covers 7 days back and 30 days ahead.

## Phases at a glance

| Phase | Focus | What it gives the team |
| --- | --- | --- |
| 1 | Places | Know when a room is free and never double-book it |
| 2 | Recurrence | Set up a weekly meeting once |
| 3 | People and privacy | See colleagues' calendars and leave, find a free time and keep sensitive meetings private |
| 4 | Longer feed | See more of your meetings in other calendar apps |

## Phase 1: Places

- A list of places per workspace, with name, capacity and note. Only workspace owners manage it. Places are archived, not deleted.
- Choose a place from the list when creating a meeting, with free text kept for one-off locations. Existing locations stay as free text.
- Filter the calendar by place.
- A day view with one column per place, and a search for free places at a given time.
- Refuse overlapping bookings of the same place, enforced in the database.
- An all-day meeting blocks its room for the whole day, in the creator's time zone.
- A timed meeting with a room needs a duration (30 minutes by default).
- Only the creator and workspace owners can change the date, time, duration or place of a meeting with a room, or cancel it. Other edits stay as today.
- Archiving a meeting frees its room. Restoring it checks for clashes again.

**Done when:** two people booking the same room for overlapping times cannot both succeed, and another member cannot move or cancel the booking.

## Phase 2: Recurrence

- Daily, weekly and monthly repeats with an end date or count.
- A series keeps the creator's time zone.
- Change or cancel one occurrence, or that one and all following.
- Place clashes checked across the whole series, with clashing dates listed.
- Each occurrence keeps its own outcomes and action items.
- The phase 1 edit rule applies to every occurrence with a room.

**Done when:** a weekly meeting survives a moved occurrence and a daylight saving change at the correct local time.

## Phase 3: People and privacy

- Open any member's calendar by picking their name.
- Compare several people side by side in day or week view, with places alongside.
- Book from a free slot, with the selected people added as attendees.
- Simple leave entry: each member records their own start and end dates. Colleagues see those days as unavailable.
- Accept, decline or tentative, visible to the organizer.
- Clash warnings while picking a time.
- A "My calendar" view.
- Private meetings, shipped together with member calendars. Only the creator and attendees see the details and can edit them. Others, including owners, see "Busy" and the booked place. Owners can still move or cancel a room booking.
- A private meeting's agenda page and files are limited to the same people.

**Done when:** a private meeting's title and content do not appear to anyone else, including in calendars, search, wiki, AI chat, day plan, ticket links, notifications, webhooks, API and feeds.

## Phase 4: Longer feed

- The calendar feed covers 30 days back and 12 months ahead.
- Repeating meetings appear correctly, including moved and cancelled occurrences.

**Done when:** a rescheduled meeting updates its existing entry in a subscribed calendar instead of adding a second one. The calendar app decides how often it refreshes.

## Not planned

Email invitations, external guests, two-way sync with Outlook or phone calendars, receiving invitations from outside, rooms shared between workspaces, and native mobile apps.

## Before building each phase

Schema changes need approval and migrations need human review, as the repository rules require. Phase 1 will likely need the PostgreSQL `btree_gist` extension to enforce room bookings.
