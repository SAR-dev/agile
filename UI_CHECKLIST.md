# UI confirmation checklist

Use this list to confirm each page's UI. Review at **1280px** and **390px**; tick the box when you are happy with the layout, density, labels and states. `Data` shows whether the page reads real Postgres data or the in-memory mock API.

## Auth and account

| Done | Page                   | Route                    | Data | Notes                                          |
| ---- | ---------------------- | ------------------------ | ---- | ---------------------------------------------- |
| [ ]  | Login: email           | `/login`                 | real | Generic response; no signup link               |
| [ ]  | Login: code            | `/login/code`            | real | Six-box input, resend cooldown, generic errors |
| [ ]  | Login: two-factor      | `/login/2fa`             | real | TOTP or recovery code                          |
| [ ]  | Accept invite          | `/invite/[token]`        | real | Email read-only, name required                 |
| [ ]  | Magic link handler     | `/auth/magic/[token]`    | real | No UI; redirects                               |
| [ ]  | Workspace picker       | `/w`                     | real | No create-workspace button                     |
| [ ]  | Account: profile       | `/account/profile`       | mock | Name/email/timezone, avatar uploader           |
| [ ]  | Account: security      | `/account/security`      | real | 2FA wizard + sessions                          |
| [ ]  | Account: notifications | `/account/notifications` | mock | Notification matrix, auto-save toast           |

## Workspace

| Done | Page           | Route                   | Data  | Notes                                 |
| ---- | -------------- | ----------------------- | ----- | ------------------------------------- |
| [ ]  | Home "For you" | `/w/[ws]`               | mixed | Real shell, mock issue/wiki sections  |
| [ ]  | Projects list  | `/w/[ws]/projects`      | real  | Star, create (owners), archive toggle |
| [ ]  | Search results | `/w/[ws]/search?q=`     | mock  | Issue/page tabs, filters, key lookup  |
| [ ]  | Notifications  | `/w/[ws]/notifications` | mock  | All/Unread/Mentions, day groups       |

## Project and issues

| Done | Page             | Route                          | Data  | Notes                                                 |
| ---- | ---------------- | ------------------------------ | ----- | ----------------------------------------------------- |
| [ ]  | Board            | `/w/[ws]/p/[key]/board`        | real* | Drag changes status; sprint header mock until Phase 8 |
| [ ]  | Backlog          | `/w/[ws]/p/[key]/backlog`      | real* | Sprint planning dialogs mock until Phase 8            |
| [ ]  | Issue list       | `/w/[ws]/p/[key]/issues`       | real  | Filters, sort, `?selected=` panel                     |
| [ ]  | Epics            | `/w/[ws]/p/[key]/epics`        | real  | Progress from child issues                            |
| [ ]  | Sprints list     | `/w/[ws]/p/[key]/sprints`      | mock  | Phase 8                                               |
| [ ]  | Sprint report    | `/w/[ws]/p/[key]/sprints/[id]` | mock  | Phase 8                                               |
| [ ]  | Project settings | `/w/[ws]/p/[key]/settings`     | real  | Labels, danger zone (owners)                          |
| [ ]  | Issue full page  | `/w/[ws]/issues/[KEY-N]`       | real  | Fields, children, links, activity                     |

## Wiki

| Done | Page              | Route                                   | Data | Notes                             |
| ---- | ----------------- | --------------------------------------- | ---- | --------------------------------- |
| [ ]  | Wiki home         | `/w/[ws]/wiki`                          | mock | Space cards, drafts               |
| [ ]  | Space overview    | `/w/[ws]/wiki/[space]`                  | mock | Page tree + cards                 |
| [ ]  | Page view         | `/w/[ws]/wiki/[space]/[pageId]`         | mock | Reading column, outline, comments |
| [ ]  | Page editor       | `/w/[ws]/wiki/[space]/[pageId]/edit`    | mock | TipTap, autosave/draft indicator  |
| [ ]  | Page history/diff | `/w/[ws]/wiki/[space]/[pageId]/history` | mock | Version list + diff               |
| [ ]  | Space settings    | `/w/[ws]/wiki/[space]/settings`         | mock | Access table, danger zone         |

The seeded mock workspace is `demo`, project `DEMO`; mock fixtures also accept the `acme` slug and `ENG` key.

## Workspace settings

| Done | Page        | Route                       | Data | Notes                              |
| ---- | ----------- | --------------------------- | ---- | ---------------------------------- |
| [ ]  | General     | `/w/[ws]/settings`          | real | Read-only lifecycle note           |
| [ ]  | Members     | `/w/[ws]/settings/members`  | real | Roles, last-owner guard            |
| [ ]  | Invites     | `/w/[ws]/settings/invites`  | real | Pending/history, resend, revoke    |
| [ ]  | AI settings | `/w/[ws]/settings/ai`       | mock | Feature switches, indexing, budget |
| [ ]  | AI usage    | `/w/[ws]/settings/ai/usage` | mock | Chart + usage table                |
| [ ]  | Storage     | `/w/[ws]/settings/storage`  | mock | Breakdown, largest files           |

## System and overlays

| Done | Page / overlay          | Route / trigger     | Notes                                       |
| ---- | ----------------------- | ------------------- | ------------------------------------------- |
| [ ]  | Not found               | any unknown URL     | Short message, Go to home                   |
| [ ]  | Server error            | `/500`              | Reference id, Retry, Home                   |
| [ ]  | No workspace access     | `/no-access`        | Sign out link                               |
| [ ]  | Maintenance             | `/maintenance`      | Static "Back shortly"                       |
| [ ]  | Issue side panel        | `?selected=KEY-N`   | 60% sheet, expand to full page              |
| [ ]  | Create issue            | `C`, `+ Create`     | Smart-create area, validation               |
| [ ]  | Command palette         | `⌘K`                | Search issues/pages, actions                |
| [ ]  | Create project          | Projects list       | Owners only                                 |
| [ ]  | Invite people           | Members/Invites     | Many emails, role                           |
| [ ]  | Start / complete sprint | Backlog/Board       | Phase 8                                     |
| [ ]  | Keyboard shortcuts      | `?`                 | Shortcut list                               |
| [ ]  | Confirm dialogs         | destructive actions | Plain effect text, danger button            |
| [ ]  | Toasts                  | any action          | Success/error feedback, Undo where possible |

## Sign-off

- [ ] Desktop (1280px) reviewed
- [ ] Phone (390px) reviewed for login, invite, notifications, home, issue view, page view and search
- [ ] Empty, loading and error states reviewed

Notes: _(add anything that needs fixing here)_
