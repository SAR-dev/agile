# Glossary

Plain-language definitions for terms you'll see in Agile and in these docs.

If a term feels unclear or inconsistent in the product, it's worth fixing — this glossary should match what people actually see.

## Work and planning

| Term | What it means |
| --- | --- |
| **Workspace** | The top-level home for a team or organization. Projects, wiki spaces, members, and settings live inside it. |
| **Project** | A collection of related tickets (for example one product or team). Projects have a short key like `ENG`. |
| **Ticket** | A single piece of work (task, bug, story, etc.). Tickets are numbered like `ENG-42`. |
| **Epic** | A larger ticket that groups related work. |
| **Subtask** | A smaller ticket that belongs to a parent ticket. |
| **Board** | A column view of work (usually by status) for an active sprint. |
| **Backlog** | Work that isn't in the active sprint yet, plus upcoming sprints. |
| **Sprint** | A time-boxed period where a team commits to a set of tickets. |
| **Status** | Where an ticket is in its workflow (for example To do, In progress, Done). |
| **Ticket type** | The kind of ticket (Story, Task, Bug, Epic, Subtask, etc.). |
| **Custom field** | An extra project field (text, number, select, user, date, checkbox). |
| **Release** | A named delivery target (for example `v1.0`) in a project. |
| **Component** | A product area within a project (for example Billing). |
| **Label** | A free-form tag used to group/filter tickets. |
| **Watcher** | Someone who gets notifications about an ticket. |
| **Burndown chart** | A sprint chart showing remaining work over time. |
| **Velocity** | How much work a team completes per sprint (often in points). |
| **Cumulative flow** | A chart showing how many tickets sit in each status category over time. |
| **Day plan** | A personal daily plan (tickets/pages/comments/meetings/plain text, timers, optional planned times, notes, blockers); shared only as visible items on the Team view. |

## Wiki

| Term | What it means |
| --- | --- |
| **Wiki** | The shared knowledge base for docs and notes. |
| **Space** | A wiki section with its own pages and access settings. |
| **Page version** | A saved published snapshot of a page. |
| **Draft** | Unpublished changes that are saved before publishing. |
| **Panel** | A callout block in a page (info/note/success/warning/error). |

## People and access

| Term | What it means |
| --- | --- |
| **Member** | A person who belongs to a workspace. |
| **Owner** | A workspace role with admin rights for that workspace. |
| **System admin** | An operator role for the whole installation (not the same as workspace content access). |
| **Invitation** | An email invite used to join (there is no public sign-up). |
| **Project lead / member / viewer** | Roles inside a restricted project (admin/work/read-only). |
| **Sign-in code** | A six-digit email code used to sign in. |
| **Magic link** | A one-time sign-in link sent by email. |
| **2FA (Two-factor authentication)** | An extra sign-in step using an authenticator app code (or recovery code). |
| **TOTP** | The rotating 6-digit code format used by authenticator apps. |
| **Recovery codes** | One-time backup codes for sign-in if you lose your authenticator app. |
| **API token** | A secret token for scripts/integrations using the REST API. |

## Notifications and integrations

| Term | What it means |
| --- | --- |
| **In-app notification** | A notification shown in the bell/inbox inside Agile. |
| **Email digest** | A batched email summary (instead of one email per event). |
| **SSE (live updates)** | A browser connection the app uses to push notification updates in near real time. |
| **Webhook** | An HTTP callback Agile sends to another system when an event happens. |
| **Automation rule** | A no-code rule: when something happens, run actions (if conditions match). |

## Running and operating Agile

| Term | What it means |
| --- | --- |
| **Self-hosted** | You run Agile on your own infrastructure. |
| **PWA (installable app)** | A web app you can install on desktop/mobile like an app. |
| **Service worker** | A small background browser script used for install/offline shell behavior. |
| **Migration** | A database schema update applied during upgrades. |
| **Backup / restore** | Copying data for safety and recovering it later. |
| **Rollback** | Returning to a previous app version after a bad release. |
| **Environment variable** | A configuration value set outside the code (URLs, secrets, feature settings). |
| **Mailpit** | A local/dev-only inbox that captures outgoing emails. |
| **Soft delete** | "Removed" from normal views, but not permanently erased immediately. |

## Japanese UI terms (reference)

The Japanese UI uses terms aligned with common Atlassian/Jira/Confluence wording where helpful.

| English | Japanese | English | Japanese |
| --- | --- | --- | --- |
| Workspace | ワークスペース | Wiki | Wiki |
| Project | プロジェクト | Space | スペース |
| Ticket | チケット | Page | ページ |
| Epic | エピック | Page version | ページの版 |
| Subtask | サブタスク | Draft | 下書き |
| Board | ボード | Publish | 公開 |
| Backlog | バックログ | Invitation | 招待 |
| Sprint | スプリント | Member | メンバー |
| Burndown chart | バーンダウンチャート | Owner | オーナー |
| Watcher | ウォッチャー | System admin | システム管理者 |
| Label | ラベル | Sign-in code | サインインコード |
| Assignee | 担当者 | Magic link | マジックリンク |
| Reporter | 報告者 | 2FA | 二要素認証 |
| Status | ステータス | Comment | コメント |
| Priority | 優先度 | Attachment | 添付ファイル |
| Notification | 通知 | API key | APIキー |
