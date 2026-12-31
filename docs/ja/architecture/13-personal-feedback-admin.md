---
source: architecture/13-personal-feedback-admin.md
source_hash: 09f32100db62980e48b052f8ca59b2b1fdb186ff8701df29b20d0b12e422ba41
---

# 13 — 個人データ、フィードバック、システム管理

いくつかの機能は**個人**に属し（To-do、一日の計画、プライベートメモ、個人カレンダーフィード）、ひとつは**インストール全体**に属し（フィードバックボード）、もうひとつは**運用者**に属します（`/admin`）。それぞれ独自のアクセス境界を持ち、意図的にテナントの権限ツリーの外に置かれています。

## プライバシーの境界

```mermaid
flowchart TB
    subgraph Private["個人ごと (共有されない)"]
        Todo["todos<br/>ワークスペース単位、元の項目へのリンク"]
        Plan["work_plan_items + work_sessions<br/>ワークスペース単位、日付 + タイムゾーン"]
        Notes["notes<br/>ワークスペースの外にあるグローバルな 1 冊のノートブック"]
        Feed["個人用 .ics フィード<br/>user_settings に SHA-256 ハッシュ化トークン"]
        Chat["AI チャット (11 を参照)"]
    end
    subgraph Shared["ワークスペース"]
        WS["チケット · コメント · Wiki · 会議"]
    end
    subgraph Instance["インスタンス全体"]
        FB["/feedback<br/>投稿 · 返信 · 投票 · 写真<br/>workspace_id なし"]
        Admin["/admin<br/>システム平面のみ"]
    end
    Private -- "元のタイトルとリンクは所有者の can() アクセスで絞り込み" --> WS
    Plan -. "team-now: 非表示でないビジー時間帯のみ、タイトルは絶対に公開しない" .-> Team["/w/[ws]/day-plan?view=team"]
    Admin -. "ワークスペース所属なし" .-> Shared
```

## To-do

`lib/todos/service.ts` + `lib/todos/sources.ts` + `lib/todos/visibility.ts`:

- すべてのクエリで `user_id = ctx.userId` で絞り込み、**かつ** `workspace:view` を要求します。
- `sourceType` / `sourceId` は To-do をチケット、ページ、コメント、ページコメントへ紐づけます。`loadSources()` は**所有者の**アクセス権で元データを読み込み、`filterVisibleTodos()` は元データが閲覧できなくなった項目を除外します。
- 部分ユニークインデックス `(user_id, source_type, source_id) WHERE done_at IS NULL` により、「To-do に追加」は重複を作らず既存の未完了項目を再利用します。競合はこのユニークインデックスで処理されます。
- 未完了一覧と完了一覧は `(created_at, id)` カーソルによる 50 件単位のページングです。

## 一日の計画、タイマー、チームビュー

`work_plan_items` は `day`、`sourceType`/`sourceId`（プレーンテキスト項目は `text` と `plain_text`）、`status`、分数 `rank`、個人用 `note`、`hidden_from_others`、任意の `planned_start_at` / `planned_end_at`（30 分刻みの実時刻）、チームに見える `blocked` / `blocked_reason` を保持します。`work_sessions` は正確な `started_at` / `ended_at` を保持し、項目ごとに実行中のセッションは 1 つまで（上限 12 時間）です。表示時は `lib/day-plan/time.ts` で閲覧者のタイムゾーンの 30 分刻みに外側へ丸めます。合計時間、所要時間、CSV エクスポートはありません。

```mermaid
flowchart LR
    Sources["担当／報告されたチケット、<br/>計画項目、会議、<br/>Wiki ページとコメント"] --> Owner["loadDays(): 所有者の can() アクセスで<br/>元データを解決し、閲覧者のアクセスで<br/>タイトルとリンクを絞り込み"]
    Owner --> Plan["/w/[ws]/day-plan<br/>rank 順の項目 · メモ · タイマー · 予定時刻<br/>提案 · ブロック · 最後に計画した日からの繰り越し"]
    Owner --> Team["/w/[ws]/day-plan?view=team<br/>現在／次／完了リスト（自分が先頭）<br/>+ 24 時間の 30 分単位ブロック<br/>セッション · 会議 · 予定時刻;<br/>非表示項目は全員から除外"]
    Plan --> Reports["dailyReport / 自分専用 rangeReport<br/>（日ごとの項目一覧、所要時間なし）"]
    Note["user_settings.dayPlanNoticeSeen"] -. "確認されるまで追加／開始を制限" .-> Plan
```

チームビューは調整に必要な項目（見えるラベル、予定時刻、ブロック理由）だけを示し、非公開メモ・非表示項目・正確なセッション時刻は一切送りません（`TeamDay` はメモを持たない専用型です）。予定時刻は閲覧者のタイムゾーンで表示され、ない項目は所有者が選んだ日に残ります。アクセスできないタイトルは「閲覧できません」とマスクされます。

![予定項目・タイマー・メモを含む個人の一日の計画](../../screenshots/08-day-plan.png)
![現在／次／完了のチームリスト](../../screenshots/21-team-view.png)

## プライベートメモ

`/notes` は**ユーザーごとに 1 つのグローバルなノートブック**で、すべてのワークスペースの外にあります（`signedInOnly`）。`notes` 行は `title`、`bodyJson`、`bodyText`、分数 `rank` を保持します。`lib/notes/service.ts` は `(rank, id)` カーソルと `ILIKE` 検索、編集時の `expectedUpdatedAt` による楽観ロック、ドラッグによる並び替え時の `pg_advisory_xact_lock(hashtext('notes:' || userId))` を使います（全件の番号振り直しにフォールバックします）。`notes_set_updated_at` はタイトルまたは本文の変更時のみ発火するため、並び替えでは表示日時が変わらず、保留中の保存も壊れません。エディターは `notes` ケイパビリティプリセットを使い、書式設定のみでアップロードや埋め込みはできません。

![プライベートメモのノートブック](../../screenshots/20-notes.png)

## フィードバックボード

`/feedback` はインスタンス全体で、**どのワークスペースにも属さない**ため、`can()` は適用されません（`lib/feedback/access.ts`）：

| 操作 | サインイン済みユーザー | 投稿者 | システム管理者 |
| --- | --- | --- | --- |
| 閲覧、投稿、返信、投票 | 可 | 可 | 可 |
| 投稿／返信の削除 | 不可 | 自身のみ | すべて可（監査ログ付き） |
| 投稿ステータスの設定 | 不可 | 不可 | 可（監査ログ付き） |

投稿はプレーンテキストのみです（URL は描画時に React のリンクノードになり、プレビューは生成されません）。`attachments` はワークスペースを必要とするため、`feedback_photos` は別テーブルです。専用の署名付き 2 段階アップロード、MIME スニッフィングの許可リスト、ClamAV スキャン、メタデータ除去、ユーザーごと 100 MB の割り当て（`pg_advisory_xact_lock(hashtext('feedback:' || userId))`）、`feedback` 画像ポリシー（既定ではサーバー側で WebP）を使います。レート制限: 投稿 10 件/時、返信 30 件/10 分、投票 60 件/分、写真 40 件/10 分。モック API には意図的にフィードバックのフィクスチャがありません。

## 個人用 `.ics` カレンダーフィード

`lib/feeds/service.ts` は乱数トークンを発行し、`user_settings.feed_token_hash` / `feed_token_expires_at` に 90 日間の有効期限とともに `sha256Hex` のみ保存します。CRLF 改行と UTF-8 安全な 75 オクテット折り返しで RFC 5545 を描画します（`renderICalendar`）。`GET /api/feed/<token>`（または `.ics`）はハッシュ検索で有効なユーザーを特定し、`loadCtxForUser(userId)` を呼び出すため、イベントはトークン所有者の `can()` で絞り込まれます — 未完了の担当／報告チケットの期限（−7…+30 日）、計画中／進行中スプリントの開始・終了（−7…+60 日）、参加予定の会議。不明なトークンは 404 を返し、`Referrer-Policy: no-referrer` によりフィード URL がリファラーに残らないようにします。`scanDueAlerts()` は `ticket_due_alerts` を通じて重複のない日次 `due_soon` 通知を作成します。

## システム管理平面（`/admin`）

`app/admin/_guard.ts`（`requireAdminPage()`）と `lib/admin/service.ts`（`requireAdmin()`）は `users.system_role = 'admin'` のみを許可します。このロールは CLI で付与され、`admin_audit` に監査記録が残ります。

![システム管理の概要](../../screenshots/15-admin-home.png)
![システム管理のユーザー一覧](../../screenshots/16-admin-users.png)
![システム管理の監査ログ](../../screenshots/17-admin-audit.png)
![システム管理の設定](../../screenshots/18-admin-settings.png)

| 領域 | 機能 |
| --- | --- |
| ユーザー | 無効化／再有効化（最後の管理者と自身の無効化は拒否）、セッション失効、2FA リセット、肩書の設定 — 無効化時は 1 トランザクションですべてのセッションと API トークンを失効 |
| ワークスペース | オーナー設定招待のメール送信のみで作成、招待の再送信、オーナー設定、割り当て、アーカイブ／復元 |
| 設定 | コンテキストごとの画像ポリシー、動画ポリシー、ウイルススキャン（`enabled`、`failClosed`、`timeoutMs`）、リアクション絵文字；書き込みは `instanceSettings` を upsert し、キャッシュを無効化して `admin_audit` に記録 |
| お知らせ | 開始／終了期間付きで最大 10 件の有効なお知らせ。サインイン済みユーザー向けに `/api/announcements/active` から取得 |
| ヘルスとアクティビティ | `lib/admin/health.ts`: DB レイテンシ、pg-boss ジョブ件数、RustFS のヘルス、オブジェクト／行数、直近の監査操作 |

アーカイブ済みワークスペースは管理者を含む**全員**からテナント平面で隠されます。復元はここで行います。システム管理者にはワークスペースのコンテンツ通知は届きません。

## 次へ

[14 — テスト、モック API、運用](14-testing-operations.md) は検証と運用でガイドを締めくくります。
