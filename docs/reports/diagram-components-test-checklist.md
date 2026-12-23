# Diagram components test checklist

Repo SAR-dev/agile, branch `develop`. Expected results come from reading the code; nothing here has been run yet. Tick an item only when it passes, and note failures under it.

## Setup

- [ ] Install dependencies with `pnpm install` and set up `.env` from `.env.example`
- [ ] Run `pnpm migrate`, then `pnpm seed`
- [ ] Run `pnpm test` and record any failures
- [ ] Run `pnpm e2e` and record any failures
- [ ] Start the app with `pnpm dev` (port 4000)

## Checks for every diagram

- [ ] Loads with no console or hydration errors
- [ ] Shows a sensible empty state with no data
- [ ] Readable in light and dark themes
- [ ] Usable at phone width without the whole page scrolling sideways
- [ ] Labels are translated after switching language
- [ ] Long names don't overlap or break the layout
- [ ] Numbers and dates match the underlying issues
- [ ] A user without access to a project sees none of its data

## Roadmap (Gantt)

- [ ] Week, month and quarter zoom keep bars on the correct dates
- [ ] A one-day item is one day wide
- [ ] Dragging a bar or its edge shows a confirm dialog listing shifted successors
- [ ] Confirming saves and survives a reload; cancelling changes nothing
- [ ] Dragging from a bar handle to another bar creates a dependency
- [ ] Escape cancels a dependency being drawn
- [ ] A successor may start on the day its predecessor ends
- [ ] A violated dependency is drawn dashed and raises a warning
- [ ] Clicking or dragging an empty track dates an undated issue
- [ ] On touch, swiping pans the grid without rescheduling
- [ ] Filtering expands the tree, and clearing it restores the saved view
- [ ] Editing the same issue in two tabs does not silently overwrite
- [ ] With more than 2,000 issues, epics are still included

## Issue timeline (project calendar page)

- [ ] Opens at today and stays there when zoom changes
- [ ] An issue with one date shows as a one-day bar
- [ ] A due date before the start date shows the span between them
- [ ] Issues with no dates are left out
- [ ] Overdue unfinished issues are highlighted; done ones are not
- [ ] Dragging never edits an issue
- [ ] A bar or title opens the issue sheet, and the key links to the issue
- [ ] Filters work, and a notice appears when results are cut off

## Meetings calendar

- [ ] Month and week views show meetings on the correct day
- [ ] Dates and times are right for a user in a different time zone
- [ ] Previous, next and today navigation work across a year boundary
- [ ] A crowded day shows “+N more” listing every hidden entry
- [ ] Overlapping meetings sit side by side in week view
- [ ] A 5-minute meeting is still readable and clickable
- [ ] A narrow screen shows the agenda view

## Team day timeline (My day)

- [ ] Blocks sit at the correct times and never overlap each other
- [ ] More than 3 lanes fold behind “+N more” and expand correctly
- [ ] The now line moves, and running timers update within about 60 seconds
- [ ] Hidden items are neither drawn nor counted, even for their owner
- [ ] A block ending near midnight stays inside the day
- [ ] A narrow screen opens scrolled to now

## Burndown

- [ ] Committed points minus completed work matches each day’s value
- [ ] Only weekdays appear, including when today is a weekend
- [ ] A running sprint has no actual values after today
- [ ] A sprint with no points counts issues instead
- [ ] Changing an estimate mid-sprint does not rewrite the added estimate
- [ ] Overview and sprint detail pages agree

## Velocity

- [ ] Each finished sprint shows its completed points and issue count
- [ ] Unfinished sprints are excluded
- [ ] Long sprint names are shortened on the axis
- [ ] The capacity hint agrees with the average of the last 3 sprints

## Cumulative flow

- [ ] To do, in progress and done add up to the issue count on each day
- [ ] Moving or reopening an issue changes the right band from that day
- [ ] A custom status counts under its own category

## Report charts

- [ ] Created vs resolved: weekly bars and the open-total line match the issue list
- [ ] Throughput: an issue reopened and finished again counts once, at its first Done
- [ ] Cycle time: points match lead and cycle days, with correct median and 85th percentile lines
- [ ] Time in status: median days match the history, and unused statuses are hidden
- [ ] Project, type, assignee and date filters update all charts
- [ ] A filtered report URL reopens with the same view
- [ ] CSV export matches what is on screen

## Workflow transition matrix

- [ ] Self-transitions show a dash, not a checkbox
- [ ] Toggling a cell saves and survives a reload
- [ ] A disallowed transition is refused on the board and in the issue view
- [ ] Required field names appear in the right cells
- [ ] Users without permission cannot change it

## Storage breakdown bar

- [ ] Segments and legend add up to the used total
- [ ] Zero usage renders cleanly
- [ ] Usage above the limit caps at 100%

## draw.io diagrams

- [ ] With a diagrams URL configured, create, save, reload and edit again
- [ ] Cancel discards changes
- [ ] A failed save keeps the editor open and shows an error
- [ ] With no URL configured, the page does not break

## Excalidraw sketches

- [ ] Create, save and re-edit a sketch with its contents intact
- [ ] Closing with no changes does not create a new version
- [ ] Fonts load with no blocked requests
- [ ] Saved sketches stay light in dark theme

## Mermaid and PlantUML

- [ ] Flowchart and sequence diagrams render in both languages
- [ ] A syntax error shows a clear message without crashing the page
- [ ] PlantUML source over 20,000 characters is refused
- [ ] Script or click handlers in diagram text do not run
- [ ] Diagrams appear when the page is printed

## UI checks

Run these on every diagram.

### Screen sizes and themes

- [ ] Looks right at 375, 768, 1280 and 1920 pixels wide
- [ ] Holds up at 200% browser zoom
- [ ] Text, lines and bars have enough contrast in light and dark themes
- [ ] Works in Chrome, Firefox and Safari, including a real phone

### Layout

- [ ] Nothing is clipped, overlapping or misaligned
- [ ] Axis labels, headers and gridlines line up with the data
- [ ] Wide diagrams scroll inside their own area, with sticky headers staying in place
- [ ] Legends match the colors and series shown
- [ ] Colors and spacing are consistent between similar diagrams

### States

- [ ] Loading placeholders match the final size, with no layout jump
- [ ] Empty and error states are clear and say what to do next
- [ ] One data point and very large data sets both look reasonable

### Interaction and accessibility

- [ ] Tooltips and popovers stay on screen and show the right values
- [ ] Hover, focus, selected and disabled states are visible
- [ ] Every action works by keyboard, or has another keyboard route
- [ ] Screen readers announce a useful summary or label
- [ ] Meaning does not depend on color alone
- [ ] Touch targets are easy to tap

## Results

Tester:

Date:

Commit:

Open failures:
