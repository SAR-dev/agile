# 01 — Running a sprint from start to finish

**Duration:** ~7 minutes · **Type:** Release/sprint life cycle · **Roles:** workspace owner / project lead

## The story

A small team has two weeks to ship a new signup flow. They plan it, hit a blocker, take on an urgent bug, and close the sprint with one item unfinished.

## Before you record

1. Use a fresh project `WEB` with no active sprint.
2. Create **Sprint 0** with two tickets of 8 points each. Start it, move both to Done, submit, and complete it. This gives the app a velocity of 16 points to compare against.
3. Create these tickets in the backlog:

| Ticket | Points | Priority |
| --- | --- | --- |
| Email signup form | 5 | High |
| Verification email | 3 | High |
| Password rules | 2 | Medium |
| Welcome page | 3 | Medium |
| Signup analytics | 5 | Low |

4. On **Welcome page**, add a link: *is blocked by* **Verification email**.
5. Record at 1280px or more, and hide personal data and browser bookmarks.

## Scene 1: The goal (0:00–0:30)

**Screen:** Project overview.

**Say:** "We have two weeks to ship a new signup flow. Here's how we run that sprint, from planning to wrap-up."

## Scene 2: Create the sprint (0:30–1:15)

**Screen:** Sprints page.

**Do**
1. Point at **Velocity**, which shows Sprint 0.
2. Click **Create sprint**.
3. Name it `Sprint 1`, set a two-week date range, and enter the goal `New users can sign up and verify their email`.

**Say:** "Every sprint starts with one clear goal. Last sprint we finished 16 points, so that's our guide."

## Scene 3: Plan the work (1:15–2:30)

**Screen:** Backlog.

**Do**
1. Open **Email signup form**. The ticket docks on the right. Show its description and estimate, then click another ticket to switch.
2. Close the panel.
3. Drag all five tickets into **Sprint 1**.
4. Click **Submit** in the **Unsaved changes** bar.
5. Go to the Sprints page and show **Capacity**: 18 committed against a 16 average.

**Say:** "I can read a ticket without losing my place in the backlog. Moves are held until I submit them. We're two points over capacity, so analytics is our stretch item."

## Scene 4: Start the sprint (2:30–3:00)

**Screen:** Sprints page, then board.

**Do**
1. Click **Start** on Sprint 1.
2. Open the board and choose **Active sprint**.
3. Point at the days left and the goal progress.

**Say:** "The sprint is live. The board shows how much time and work is left."

## Scene 5: Daily work (3:00–4:15)

**Screen:** Board.

**Do**
1. Drag **Email signup form** and **Verification email** to **In progress**, then **Submit**.
2. Open **Verification email** and add the comment `Template is ready, testing delivery`.
3. Drag **Email signup form** to **Done**, then **Submit**.
4. Group the board by **Assignee**, then switch back to **None**.

**Say:** "In standup we walk the board. Updates and questions stay on the ticket, and grouping by assignee shows who has too much."

## Scene 6: A blocker (4:15–4:45)

**Screen:** Board with **Welcome page** open.

**Do**
1. Show the blocked warning.
2. Try changing its status to **Done**. When the dialog appears, cancel.

**Say:** "The welcome page depends on the verification email. The app stops us from closing it too early. A project lead can override, and that gets recorded."

## Scene 7: An urgent bug (4:45–5:30)

**Screen:** Board, then Sprint 1 report.

**Do**
1. Create a bug: `Signup button does nothing on mobile`, 2 points, **High** priority, in Sprint 1.
2. Open the Sprint 1 report from the Sprints page.
3. Show **Scope changes** and the **Burndown**.

**Say:** "Real sprints change. The bug is logged as added mid-sprint, so nobody has to guess later why the numbers moved."

## Scene 8: Close the sprint (5:30–6:30)

**Screen:** Board.

**Do**
1. Move **Verification email**, **Password rules**, **Welcome page** and the bug to **Done**. Leave **Signup analytics**. Click **Submit**.
2. Click **Complete sprint**.
3. Choose **New sprint** for the incomplete ticket and name it `Sprint 2`.

**Say:** "We met the goal. Analytics moves to the next sprint, and the history of this one is kept."

## Scene 9: Look back (6:30–7:00)

**Screen:** Sprint 1 report, then Sprints page.

**Do**
1. Show the **Completed**, **Not completed** and **Carried over** results.
2. End on the **Velocity** chart.

**Say:** "We committed 18 points, added 2, finished 15 and carried over 5. That's what we use to plan Sprint 2."

## Expected results

- Velocity shows 16 from Sprint 0; Capacity shows 18 committed against a 16 average.
- Board Active sprint view shows the goal, days left and goal progress.
- Welcome page carries a **Blocked** badge and refuses Done with a confirmation dialog until the blocker is done.
- Sprint 1 report shows the mid-sprint bug in Scope changes and a Burndown curve.
- On completion, 15 points finish, 5 points roll to Sprint 2, and `sprint_ticket_history` records the outcomes.

## Recording tips

- A sprint recorded in one sitting has an almost flat burndown. For a realistic curve, record scenes 5–8 on different days.
- Pause for a second after each **Submit** so viewers can see the result.
- Do one silent rehearsal first, then reset the data and record.

## Feature combinations exercised

Sprint lifecycle · capacity & velocity · backlog drag · docked ticket panel · unsaved-move bar · board grouping · enforced blocking · comments · scope & burndown · completion rollover.
