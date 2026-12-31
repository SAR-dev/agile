# UI and AI requirements

Checked against `develop` at `d0131ce6`, 29 December 2026. Findings come from reading the code, except where a test is mentioned.

| # | Requirement | State today | Work |
| --- | --- | --- | --- |
| 1 | Notification icon button tooltip | Fixed in this change | Done |
| 2 | Loading placeholder keeps the shell on desktop | Fixed; saved widths still jump on hard reload | Check by eye |
| 3 | Switch between announcements with arrows | Arrows built; choice now kept across pages | Done, check by eye |
| 4 | No "Starred" menu in the project sidebar | Removed on desktop, kept on phones | Done |
| 5 | Scrollable board columns | Done; tested in Chromium | Check by eye |
| 6 | How to add statuses | Built; user guide corrected | Done |
| 7 | AI answers questions about project operation | Connected to the chat; answers not yet tried with a real model | Check by eye |

## 1. Notification tooltips

**Done:** the top-bar bell and the archive, done and mark-read buttons now show a tooltip on hover and keyboard focus, using their translated labels.

**Check by eye:** the tooltip does not stay over the open bell menu.

## 2. Desktop loading placeholder

**Reported:** the rail, sidebar and top bar disappear while loading.

**Cause:** moving between workspace, account, notes, feedback and admin showed the public loader from `app/loading.tsx` or `app/w/loading.tsx`.

**Done:** those loaders now draw the shell skeleton for signed-in destinations. The skeleton matches the destination's rail and sidebar, including saved widths, and no longer adds a sidebar to notes or a rail to feedback.

**Still open**
- While changing area, the rail, sidebar and top bar are placeholders in the same positions. Keeping the live ones needs one shell layout shared by all areas.
- On hard reload, a resized sidebar, expanded rail or collapsed admin sidebar starts at the default size and then adjusts.

**Requirement**
- While a signed-in page loads, the rail, sidebar and top bar stay visible. Only the content area shows placeholders.
- Admin keeps its layout without a rail.

**Done when:** on a slow connection at 1280px, hard reload and navigation between workspace, account, notes, feedback and admin never remove the shell or shift it.

## 3. Multiple announcements

**Done:** previous and next arrows with a position counter already existed. The selected announcement is now kept when the page changes. A component test covers both.

**Behavior:** newest first, at most 10, signed-in users only. A full reload starts at the newest.

**Check by eye:** publish two announcements and switch between them.

## 4. Starred menu in the project sidebar

**Done:** project sidebars no longer show "Starred". The phone menu keeps it, because the rail's project list appears only from 768px. Other sidebars are unchanged.

## 5. Board column scrolling

Page: `/w/demo/p/BK4Y/board`

**Done:** each column is at most the window height and its ticket list scrolls. A dragged card scrolls the column before the page, and cards scrolled out of view are not drop targets.

**Requirement**
- Limit each column to the visible window height and scroll its ticket list vertically.
- Keep the column header and "Create" button visible.
- Keep sideways scrolling between columns.

**Done when**
- 100 tickets in one column do not make the page grow.
- Dragging a ticket scrolls the column near its top and bottom edges.
- It works when grouped by assignee or epic, with the announcement banner shown, and on a phone.

**Check by eye:** drag with a finger on a real phone, and try Safari and Firefox. Only Chromium was tested.

## 6. Adding statuses

A workspace **owner** can do this now:

1. Open **Settings → Statuses** (`/w/demo/settings/statuses`).
2. Enter a name, then choose a category (To do, In progress or Done) and a color.
3. Add it, then move it up or down to set the board column order.

Statuses apply to **every project in the workspace**. They can be renamed, archived and restored. New tickets start in the first active status in the To do category.

**Done:** the English and Japanese user guides now say this is owner-only and describe the steps.

## 7. Project operation help in the AI chat

**Goal:** people can ask how to do something, such as "How do I add a status?", and get a correct answer.

**Done:** every chat sends the user guide and behavior reference sections that match the question, within 4,000 of the 16,000 context characters, with the asker's role and a link to the guide section. See `docs/architecture.md`, "AI and chat". Project chat still sends tickets, the active sprint and excerpts of recent wiki pages as before.

**Check by eye:** ask sample questions in English and Japanese with a real model, as an owner and as a member, and open the links.

**Limits**
- Matching is by keyword, so a question worded unlike the documentation can miss.
- Japanese questions reach the English behavior reference through a short term list.
- The product owner still has to confirm the reference's rules are intended.

**Decision:** "project docs" means the app's own documentation (option A). Option B is kept for reference.

**Option A (chosen): app documentation**
- Use the user guide for "how do I" questions and `docs/behavior-reference.md` for rules.
- Split both into sections and pick the ones that match the question.
- Send them within a fixed share of the 16,000-character context limit.
- Use the Japanese guide for Japanese users.
- Link each answer to the guide section in `/docs`.
- State the required role, and do not suggest actions as available to someone who lacks it.
- Make sure both files are included in the production build.

### Behavior reference (`docs/behavior-reference.md`)

**Purpose:** answer "what happens if…" and "why can't I…" questions. The user guide keeps the "how do I…" steps.

**Content rules**
- One question per `###` heading, understandable without the rest of the file.
- State the condition, the result, who is allowed or can override, and what to do next, where each applies.
- End each entry with an **Also called** line listing the words people are likely to search for.
- Name the source files in a `<!-- source: … -->` comment. Do not send these comments to the AI.
- Take rules from the code and tests, and have the product owner confirm they are intended.
- Do not repeat steps from the user guide.
- Write in English first. Add a Japanese copy if Japanese test questions match the wrong sections.

**Coverage**

| Topic | State |
| --- | --- |
| Tickets: status, blockers, assignment, archive, restore, hierarchy | Done |
| Sprints: permissions, start, completion, deletion, cycles | Done |
| Tickets: moving between projects, bulk edits, cloning, links | Done |
| Roles and permissions outside tickets and sprints | Done |
| Wiki: access, publishing conflicts, versions | Done |
| Notifications: who gets what, and when | Done |

**Upkeep:** a change in behavior updates its entry in the same pull request.

**Done when:** every topic above is covered and reviewed, each source file named exists, and sample questions return the right entry.

**Option B (not chosen): project wiki pages**
- Search pages in spaces linked to the project, instead of taking the 5 most recent.
- Send matching passages only from pages the person can read.
- Cite the pages used.

**Done when**
- A set of test questions gets answers matching the documentation.
- The assistant says so when the documentation has no answer.
- Text from documents is treated as data, not instructions.
- Restricted wiki content never reaches people without access.

Start with keyword or full-text matching. Add semantic search only if test questions show it is needed.

## Remaining, in suggested order

1. Item 7: try the answers with a real model, and add semantic search only if test questions show it is needed.
