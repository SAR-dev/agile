# Glossary

Plain-language meanings for the words used in the app and in the other
documents. If a term here does not match what you see in the app, please tell
a maintainer so this page can be fixed.

## Work and planning

| Term                | Meaning                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workspace**       | The top-level space for one team or organisation. Everything else (projects, wiki, members) lives inside a workspace, and people only see workspaces they belong to.                                |
| **Project**         | A collection of related issues, such as one product or one team's work. Each project has a short key (for example `ENG`).                                                                           |
| **Issue**           | A single piece of work: a task, bug or story. Issues are identified by the project key and a number, such as `ENG-42`.                                                                              |
| **Epic**            | A large piece of work that groups several smaller issues.                                                                                                                                           |
| **My day**         | A person's daily work plan: issues, pages, comments and meetings for a day, with start/end timers and a daily report. |
| **Group**          | A workspace-wide team unit (planned): one per person, edited by a system admin, visible to everyone; it decides whose work detail crosses between groups. |
| **Subtask**         | A smaller issue that belongs to a parent issue.                                                                                                                                                     |
| **Board**           | A visual view of the active sprint with columns for To do, In progress and Done. Dragging a card changes its status.                                                                                |
| **Backlog**         | The list of work that is not yet in a sprint, plus the upcoming sprints, ordered by priority.                                                                                                       |
| **Sprint**          | A fixed period of time (often one to two weeks) in which a team commits to finishing a chosen set of issues.                                                                                        |
| **Burndown chart**  | A graph in the sprint report showing how much planned work remains over time.                                                                                                                       |
| **Status**          | Where an issue sits in the workflow (To do, In progress, Done by default). Workspaces can add their own; every status also has a category — To do, In progress or Done — that reporting buckets by. |
| **Issue type**      | The kind of an issue (Story, Task, Bug, Epic, Subtask by default), with a rule for how it nests under parents.                                                                                      |
| **Custom field**    | An extra field a project defines on its issues (text, number, select, user, date or checkbox), on top of the built-in ones.                                                                         |
| **Product release** | A named target a project ships toward (for example "v1.0"), with planned and release dates. Not to be confused with a release of the app itself.                                                    |
| **Component**       | A sub-area of the product a project owns (for example "Billing"), with an optional lead.                                                                                                            |
| **Velocity**        | The points a team completed in each finished sprint, shown as a bar chart; it trends how much gets done per sprint.                                                                                 |
| **Cumulative flow** | A chart of how many issues sat in each status category over time; widening bands mean growing work in progress.                                                                                     |
| **Watcher**         | Someone who gets notified about changes to an issue.                                                                                                                                                |
| **Label**           | A free-form tag used to group or filter issues.                                                                                                                                                     |

## Wiki

| Term             | Meaning                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Wiki**         | The shared knowledge base: documents, how-tos and notes.                                                                                         |
| **Space**        | A section of the wiki with its own pages and its own access level (none, view, edit or admin).                                                   |
| **Page version** | A saved copy of a page each time it is published. You can compare versions and restore an older one.                                             |
| **Draft**        | Your unpublished changes to a page. Drafts save automatically; **Publish** makes them visible to others.                                         |
| **Panel**        | A highlighted callout box inside a page (info, note, success, warning or error), marked with an icon and colour so it stands out from body text. |

## People and access

| Term                                | Meaning                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Invitation**                      | The only way to get an account. A workspace owner sends an email invite; there is no public sign-up.                                                                                                                                                                                                            |
| **Member**                          | A person in a workspace. Members can see every project in it and work on issues, sprints and the wiki (subject to wiki space access).                                                                                                                                                                           |
| **Owner**                           | A workspace role with extra rights: managing members, invites, storage and wiki spaces.                                                                                                                                                                                                                         |
| **System admin**                    | An operator of the whole installation (not just one workspace). System admins use the **System admin** area to manage users, workspaces and announcements. Being a system admin grants no access to any workspace's contents; that still requires membership. Only whoever runs the server can grant this role. |
| **Sign-in code**                    | A six-digit code emailed to you when you sign in. It expires after 10 minutes.                                                                                                                                                                                                                                  |
| **Magic link**                      | A one-time sign-in link sent by email, used instead of typing the code.                                                                                                                                                                                                                                         |
| **Two-factor authentication (2FA)** | A second proof of identity after the emailed code, using an authenticator app. Recommended for system admins; once enabled it is required at sign-in.                                                                                                                                                           |
| **TOTP**                            | The kind of rotating six-digit code that an authenticator app produces.                                                                                                                                                                                                                                         |
| **Recovery codes**                  | One-time codes that let you sign in if you lose your authenticator app. Store them somewhere safe.                                                                                                                                                                                                              |
| **Announcement**                    | A banner message shown to every signed-in person, used for notices such as planned maintenance.                                                                                                                                                                                                                 |
| **Project lead / viewer**           | Per-project roles on a restricted project: leads administer the project, members do the work, viewers only look. Unrestricted projects behave as before for every workspace member.                                                                                                                             |
| **API token**                       | A secret a workspace owner creates for scripts to use the REST API. It belongs to one workspace, carries read or read-write scopes, is shown once, and can be revoked instantly.                                                                                                                                |

## Notifications

| Term                    | Meaning                                                                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **In-app notification** | A message in the bell and inbox inside the app. It appears as soon as the server pushes it, or within 60 seconds at the latest.                                                           |
| **Email digest**        | One batched email at 08:00 in your timezone instead of a separate email for each event. Choose it under **Account → Notifications**; `notifications.md` explains the details.             |
| **Live update (SSE)**   | A one-way connection from the server to your browser (Server-Sent Events). It lets the bell update without reloading. If it drops, the 60-second poll catches up. See `notifications.md`. |

## Running the app

| Term                      | Meaning                                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Self-hosted**           | You run the app on your own server instead of using a vendor's cloud service.                                                                                           |
| **PWA (installable app)** | A website that can be installed on a computer or phone so it opens in its own window with its own icon. See "Installing the app on your device" in `user-guide.md`.     |
| **Service worker**        | A small background script that makes installing possible and shows the "You're offline" page. It never stores workspace data.                                           |
| **Release**               | A numbered, tagged version of the app that is built into an image and published for deployment.                                                                         |
| **Image (Docker image)**  | A packaged copy of the app, ready to run on a server.                                                                                                                   |
| **Migration**             | A step that updates the database layout when the app changes. Migrations are run deliberately, never automatically on start-up.                                         |
| **Backup / restore**      | A saved copy of the database and uploaded files, and the practice of loading it back to prove it works.                                                                 |
| **Rollback**              | Going back to the previous release if a new one has a problem.                                                                                                          |
| **Environment variable**  | A setting (such as a server address or a secret key) supplied outside the code. They are listed in `env.md`.                                                            |
| **Webhook**               | An outgoing HTTP call the app makes to your URL when something happens (an issue is created, a sprint completes…), signed so the receiver can verify it came from here. |
| **Automation rule**       | A no-code rule: when a trigger happens (an issue is created, a status changes…), check optional conditions and then set fields, assign, comment or call a webhook.      |
| **Mailpit**               | A development-only inbox that catches the emails the app sends, so no real email goes out while testing.                                                                |
| **Soft delete**           | Removing something from view without erasing it, so history is kept. Issues, comments, pages and attachments work this way.                                             |

## Japanese terms

The Japanese UI uses these terms, aligned with Atlassian's Japanese terms so
people migrating from Jira and Confluence recognise them. A later review can
refine the list.

| English        | Japanese             | English                   | Japanese         |
| -------------- | -------------------- | ------------------------- | ---------------- |
| Workspace      | ワークスペース       | Wiki                      | Wiki             |
| Project        | プロジェクト         | Space                     | スペース         |
| Issue          | 課題                 | Page                      | ページ           |
| Epic           | エピック             | Page version              | ページの版       |
| Subtask        | サブタスク           | Draft                     | 下書き           |
| Board          | ボード               | Publish                   | 公開             |
| Backlog        | バックログ           | Invitation                | 招待             |
| Sprint         | スプリント           | Member                    | メンバー         |
| Burndown chart | バーンダウンチャート | Owner                     | オーナー         |
| Watcher        | ウォッチャー         | System admin              | システム管理者   |
| Label          | ラベル               | Sign-in code              | サインインコード |
| Assignee       | 担当者               | Magic link                | マジックリンク   |
| Reporter       | 報告者               | Two-factor authentication | 二要素認証       |
| Status         | ステータス           | Comment                   | コメント         |
| Priority       | 優先度               | Attachment                | 添付ファイル     |
| Notification   | 通知                 | API key                   | APIキー          |
| Slash menu     | スラッシュメニュー   | Panel                     | パネル           |
