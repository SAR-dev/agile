# Phase 4 UI confirmation checklist

Comments, replies, mentions and notifications. Review at **1280px** and **390px**; tick when the layout, labels, states and interactions are correct. `Data` shows whether a screen reads real Postgres data.

## Issue discussion

| Done | Page / surface            | Route / location                    | Data | Notes                                                             |
| ---- | ------------------------- | ----------------------------------- | ---- | ----------------------------------------------------------------- |
| [ ]  | Issue comments tab        | `/w/[ws]/issues/[KEY-N]` → Comments | real | Threaded list, newest first, one level of replies                 |
| [ ]  | Comment composer          | Issue page + side panel             | real | `@` mention autocomplete, save, cancel                            |
| [ ]  | Comment item              | Issue page + side panel             | real | Hover toolbar: reply, edit, react, delete; edited/deleted markers |
| [ ]  | Reply thread              | Under each top-level comment        | real | Exactly one level; reply box inline                               |
| [ ]  | Activity tab              | `/w/[ws]/issues/[KEY-N]` → Activity | real | Issue events, including comment events                            |
| [ ]  | Issue side panel comments | `?selected=KEY-N` on board/list     | real | Same thread as the full page                                      |
| [ ]  | Mention popover           | Composer `@` trigger                | real | Workspace-member search, keyboard selection                       |

## Notifications

| Done | Page / surface       | Route / location                   | Data | Notes                                                 |
| ---- | -------------------- | ---------------------------------- | ---- | ----------------------------------------------------- |
| [ ]  | Notifications page   | `/w/[ws]/notifications`            | real | All / Unread / Mentions tabs, day groups              |
| [ ]  | Notification item    | Notifications page + bell dropdown | real | Actor sentence, target chip, excerpt, unread dot      |
| [ ]  | Mark read / all read | Notifications page + bell          | real | Unread count updates immediately                      |
| [ ]  | Bell dropdown        | App shell top bar                  | real | Recent notifications, unread count, link to full page |
| [ ]  | Target links         | Notification rows                  | real | Issues and wiki pages open correctly                  |
| [ ]  | Empty state          | No notifications                   | –    | "You're all caught up"                                |

## Preferences

| Done | Page / surface        | Route / location         | Data | Notes                                                       |
| ---- | --------------------- | ------------------------ | ---- | ----------------------------------------------------------- |
| [ ]  | Notification settings | `/account/notifications` | real | Matrix: type × in-app/email, auto-save "Saved" confirmation |
| [ ]  | Email digest          | `/account/notifications` | real | Off / daily, timezone note                                  |
| [ ]  | Settings link         | Notifications page       | –    | Links to account notification settings                      |

## Sign-off

- [ ] Desktop (1280px) reviewed
- [ ] Phone (390px) reviewed for issue comments and notifications
- [ ] Empty, loading and error states reviewed

Notes: _(add anything that needs fixing here)_
