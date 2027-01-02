---
source: architecture/10-notifications-and-jobs.md
source_hash: 023b9f3a45962cbfb578df43f6897afd1d4cd5b151c2058acd7c8364101bdcca
---

# 10 — 通知とバックグラウンドジョブ

通知は Postgres に行を書き込み、ライブ SSE ストリームがベルを更新し、メール / メールダイジェスト / クリーンアップ / 動画 / Webhook / リマインダーは **pg-boss**（Postgres をバックエンドにしたジョブキュー — Redis は不要）上で動作する独立した `worker.js` プロセスで実行されます。メール配信は **ベストエフォート** であり、失敗してもコードやトークンを含めずにログに記録するだけで、元のリクエストは失敗しません。

## プロダクトイベントからベルとメールへ

```mermaid
flowchart TB
    Prod["プロダクトイベント<br/>担当者、ステータス、メンション、返信、<br/>ページ公開／ウォッチ、アクセス申請、<br/>期限アラート、自動化の notify"]
    Bus["lib/notifications/bus.ts notifyUser()"]
    Pref["無効化ユーザー / システム管理者はスキップ;<br/>notification_prefs + user_settings を読み込み;<br/>両チャンネルがオフなら return"]
    TX["トランザクション:<br/>advisory lock による任意の集約<br/>または INSERT notifications<br/>（email_pending = emailEnabled）"]
    Notify["pg_notify('agile_notifications', id のみ)"]
    SSE["lib/notifications/realtime.ts<br/>session モードの pg.Client 1 つで LISTEN<br/>→ /api/notifications/stream SSE"]
    Bell["ベル: SSE イベント → 認証付き再取得<br/>+ 60 s ポーリングのフォールバック"]
    Inbox["受信箱: /w/[ws]/notifications<br/>タブ、スヌーズ、アーカイブ、既読化"]
    Mail["即時メール<br/>（日次ダイジェストまたは多数のウォッチャー対象でない場合）"]
    Bus --> Pref --> TX --> Notify --> SSE --> Bell
    TX --> Inbox
    TX --> Mail
    Prod --> Bus
```

主な不変条件:

- **ネットワーク上に本文を載せない:** `pg_notify` のペイロードと SSE の `event: notification` には id とタイムスタンプのみを含め、ブラウザは認証済みアクションからデータを再取得します。
- **送信時のアクセス再確認:** `filterViewableByUser()` がメールを組み立てる前にプロジェクトの役割とページのアクセス権を再確認するため、通知作成から配信までの間に権限が変更されるとメールは抑制されます。
- **`LISTEN` 用の `pg.Client` は 1 つ** だけ使い、`sessionDatabaseUrl` で接続します（トランザクションプーラーは `LISTEN` できません）。SSE は 25 秒ごとに `: ping` を送り、`maxDuration = 60` によってサーバーレス側で接続を回収し、`EventSource` が再接続します。
- **集約（Coalescing）:** `coalesce` に対応するイベント種別は `pg_advisory_xact_lock(hashtext('notify-coalesce:...'))` を取り、一定の時間窓内では重複して挿入せず、既存の未読行を更新します。
- **多数のウォッチャー**（10 件以上のチケットをウォッチ）および **日次メールダイジェスト** の設定を持つユーザーは、即時メールをスキップしてまとめられたダイジェストを受け取ります。
- **取得してから送信（Claim-before-send）:** `queueNotificationEmails()` と `sendDailyDigests()` は `WHERE email_pending = true AND emailed_at IS NULL RETURNING id` で `emailed_at` と `email_pending = false` をアトミックに設定します。SMTP 失敗時はその取得を保留状態に戻します。ダイジェストは **ユーザーのタイムゾーンの 08:00** に実行されます（サーバーレス cron 向けに UTC の `force` オプションあり）。
- **自動化通知はアプリ内のみ** (`IN_APP_ONLY_TYPES`) で、メールにもダイジェストにも含まれません。
- 通知の保持期間は 90 日（`cleanup.expired`）です。`ticket_events` は無期限に保持されます。

## ディスパッチモード

```mermaid
flowchart LR
    subgraph Boss["JOB_DISPATCH=boss（Docker / セルフホスト）"]
        App["app / services"] -->|"sendJob / enqueueDelivery"| PG[("pg-boss キュー<br/>PostgreSQL 内")]
        PG --> W["worker.js<br/>13 種類のジョブハンドラー<br/>+ UTC スケジュール"]
        W -->|"POST /api/jobs/*<br/>Bearer JOB_SECRET"| Cron["app/api/jobs/*"]
        W --> SMTP["SMTP"]
        W --> S3["RustFS"]
    end
    subgraph Sweep["JOB_DISPATCH=sweep（サーバーレス）"]
        A2["app が email_pending / pending delivery の<br/>行を残す"] --> V["vercel.json crons<br/>GET /api/jobs/*"]
        V --> H["スイープハンドラー<br/>（FOR UPDATE SKIP LOCKED）"]
        H --> SMTP2["SMTP"]
    end
```

すべての `/api/jobs/*` エンドポイントは `authorizedJob()`（`lib/jobs/authorize.ts`）を呼びます。`sha256Hex(Bearer)` と `JOB_SECRET`（フォールバック `CRON_SECRET`）を定数時間比較し、**`AUTH_SECRET` は決して使わず**、シークレット未設定時は fail-closed です。`withJobRequestId` が相関 ID を付与します。POST（ワーカー）と GET（Vercel Cron）の両方を受け付けます。

## `worker.js` の 13 種類の pg-boss ハンドラー

起動時に `JOB_SECRET`、`TOTP_ENC_KEY`、ストレージ認証情報を検証し、`boss.start()` を呼んでキューを作成し、S3 バケットと CORS を準備し、ワーカーを登録し、UTC の cron スケジュールを設定し、30 秒ごとにハートビートファイルを書き出します。`traced()` は失敗したジョブをジョブ ID とともにログへ記録して再スローし、pg-boss に再試行させます。

| キュー | スケジュール（UTC） | 処理内容 |
| --- | --- | --- |
| `email.send` | オンデマンド | 1 通のメールを送信（`transport.sendMail`）。`notificationId` が UUID の場合に `emailed_at` / `email_pending = false` を記録。`retryLimit: 5`、指数バックオフ |
| `email.catchup` | `0 * * * *` | `/api/jobs/email-catchup` へ POST → `queueNotificationEmails()`（保留行 ≤ 100 件、取得してから送信） |
| `notification.digest` | `0 * * * *` | `/api/jobs/digest` へ POST → `sendDailyDigests()`。各ユーザーの現地時刻 08:00 に、未読行をワークスペースごとにまとめます |
| `cleanup.expired` | `17 3 * * *` | `cleanupStatements()`（`lib/jobs/cleanup-sql.mjs`）を実行するトランザクション：`ai_chats`（90 日超・固定なし）、通知（90 日）、配信履歴（30 日）、自動化の実行履歴（180 日）、ページ閲覧履歴（400 日）、ログインコード / セッション（7 日）、レート制限（2 時間） |
| `cleanup.attachments` | `7 * * * *` | 停滞した動画を失敗扱いにし、古い `pending` / 論理削除済みの添付ファイルオブジェクト、フィードバック写真、チャットファイルを削除（1 回あたり ≤ 500 件） |
| `video.process` | オンデマンド | `video-job.js`: `lib/videos/job.ts` の `processVideoJob`（ffmpeg-static H.264/AAC、並列数 ≤ 4） |
| `webhook.deliver` | オンデマンド | `handleWebhookDeliver`: advisory lock と再試行を伴う署名付き外向き配信 |
| `meeting.reminders` | `37 * * * *` | `/api/jobs/meeting-reminders` へ POST → `scanMeetingReminders()` |
| `sprint.cycles` | `15 5 * * *` | `/api/jobs/sprint-cycles` へ POST → `runCycleAutomation()` |
| `automation.due_scan` | `30 7 * * *` | `/api/jobs/automation-due` へ POST → `scanDueDateRules()`、`scanDueAlerts()`、`scanStalePageAlerts()`（7 日間の重複排除） |
| `automation.schedule` | `5 * * * *` | `/api/jobs/automation-schedule` へ POST → `scanScheduledRules()` |
| `git.backfill` | 随時 | `/api/jobs/git-backfill` へ POST → `backfillConnection()` |
| `git.comment` | 随時 | `/api/jobs/git-comment` へ POST → `commentOnLinkedPullRequests()`。`sweep` モードでは Webhook の応答後に実行 |

サーバーレスのスイープ用エンドポイント（`vercel.json`）は `sprint-cycles`、`digest`（GET で `force=true`）、`email-catchup`、`webhook-deliveries`、`automation-due`、`automation-schedule`、`cleanup` をカバーします。

## 次へ

[11 — AI とワークスペースチャット](11-ai-and-chat.md) では、AI の下書きとコンテキストを意識したチャットが安全に組み立てられる仕組みを説明します。
