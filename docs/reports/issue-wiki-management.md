# Easier issue and wiki management

Feature proposal for SAR-dev/agile (`develop`) · 24 December 2026 · Draft

## Goal

Work often starts in a comment or a wiki page and then has to be retyped as an issue. The aim is to turn that text into tracked work in a few seconds, and to keep a link back to where it came from.

## What already exists

These do not need to be built again:

- A comment can be added to a private to-do list.
- Meeting action items can be converted into issues.
- Typing `#` in the wiki editor inserts a live issue chip.
- Issue pages already look up the wiki pages that mention them.

We found no way to create an issue from a comment or from selected text.

## Proposed features

| # | Feature | Value | Size |
|---|---|---|---|
| 1 | Create issue from a comment | High | Medium |
| 2 | Create issue from selected text | High | Medium |
| 3 | Turn checklist items into issues | Medium | Medium |
| 4 | Add a comment or selection to an existing issue | Medium | Small |
| 5 | Show similar issues while creating | Medium | Small |
| 6 | Save a discussion's outcome to the wiki | Medium | Large |

Sizes are rough relative estimates.

## 1. Create issue from a comment

This works on issue comments and wiki page comments.

**Flow**

1. Open the comment's **⋯** menu and choose **Create issue**.
2. The normal create dialog opens, already filled in.
3. Check the fields and press **Create**.
4. A toast shows the new key with an **Open** link. The comment shows a chip such as *Created ENG-57*.

**What is filled in**

| Field | Value |
|---|---|
| Title | First sentence of the comment, up to 255 characters |
| Description | The quoted comment, its author and a link back |
| Project | The current issue's project; on wiki pages, the space's linked project, otherwise the user chooses |
| Type | Task |
| Assignee | Empty |
| Relation | On an issue comment, a **relates to** link to the original issue, with an option for **subtask** where the type rules allow it |

Nothing is created until the user confirms.

**Done when**

- The action appears only for people who can create issues in at least one project.
- The new issue and the source link are saved in one transaction.
- A double click creates one issue.
- A second, deliberate issue from the same comment is allowed, after showing the existing one.
- Editing or deleting the comment does not change the issue.

## 2. Create issue from selected text

Select text in a wiki page or issue description and choose **Create issue** from the selection menu. The first line becomes the title and the selection becomes the description.

In edit mode, offer to replace the selection with an issue chip. The change is published with the page as usual. In read mode, create the issue and leave the page unchanged.

Selecting several list items offers **One issue** or **One issue per item**, with a preview before anything is created.

## 3. Turn checklist items into issues

Add **Convert to issue** to issue checklist items and wiki task list items.

- From an issue, create a subtask if the type rules allow it, otherwise a related issue.
- Replace the converted item with the issue chip, so it is not tracked twice.
- Offer **Convert all unchecked items** with a preview.

## 4. Add to an existing issue

Next to **Create issue**, offer **Add to existing issue**. The user searches by key or title, and the quoted text is posted as a comment with a link to the source. This avoids duplicates when the problem is already tracked.

## 5. Show similar issues

While the user types a title, show up to five open issues with similar titles from projects they can view. It is a suggestion only and never blocks creation. The database already has a trigram index on issue titles.

## 6. Save a discussion to the wiki

On a closed or pinned thread, offer **Save to wiki**. The user picks a page, edits a short summary and adds it as a draft with a link to the thread. A person publishes it. AI drafting can be an option later for workspaces that have it configured.

## Technical approach

**One shared source link.** Add a table that records where an issue came from, for features 1 to 3.

| Column | Purpose |
|---|---|
| `issue_id` | The issue that was created |
| `source_type` | Issue comment, page comment, page, description or checklist item |
| `source_id` | The source record |
| `request_id` | Unique per dialog submit, to stop double creation |
| `created_by`, `created_at` | Audit |

**Reuse the meeting conversion pattern.** `createIssueFromActionItem` in `lib/meetings/write.ts` already creates the issue inside a transaction, records where it came from and runs automations after commit.

**Permissions.** The user must be able to view the source and create in the target project. Check both on the server.

**Restricted content.** Copying from a restricted page or project can show it to a wider group. Warn before creating, and hide the source title and link from people who cannot view the source.

**Attachments and images.** An attachment can have only one parent. Copy the file to the new issue instead of moving or sharing the record, and count it against the storage quota.

**Languages.** Add every label in English and Japanese.

## Delivery order

1. **Before starting:** fix the two editing bugs from the database review. Issues with a deleted parent, or an assignee who has left, cannot currently be edited.
2. **Release 1:** features 1 and 4, with the source link table.
3. **Release 2:** features 2 and 3.
4. **Release 3:** features 5 and 6.

## How to tell if it helps

- Share of new issues created from a comment, page or checklist
- How many of those are closed as duplicates
- How often the dialog is opened and then cancelled

The first two can be counted from the source link table and issue data. Cancellations would need a separate event.

## Open questions

1. Should creating an issue from a comment also post an automatic reply in the thread?
2. Should the comment's author be added as a watcher?
3. Should the default type be set per project?
4. Should the REST API accept a source link too?
