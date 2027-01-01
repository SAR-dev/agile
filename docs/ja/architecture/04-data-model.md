---
source: architecture/04-data-model.md
source_hash: fa32412a034bde200aebe6300d420c78d7ba9e0bc84ca563682716a3cb6d0ba1
---

# 04 — データモデルとデータベースのルール

PostgreSQL 16 は、**アプリケーションデータ、セッション、全文検索、ジョブキュー（pg-boss）**の単一の真実の情報源です。Drizzle（`db/schema/*.ts`）は 21 のスキーマファイルにわたって 91 のテーブルを定義し、`db/migrations/` の 58 の SQL マイグレーションが拡張機能、生成列、制約、部分ユニークインデックス、トリガーを追加します。Redis も独立した検索サービスもありません。

## 主要なエンティティの関係

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : "所属する"
    USERS ||--o{ SESSIONS : "持つ"
    USERS ||--o{ API_TOKENS : "作成する"
    WORKSPACES ||--o{ MEMBERSHIPS : "持つ"
    WORKSPACES ||--o{ PROJECTS : "含む"
    WORKSPACES ||--o{ SPACES : "含む"
    PROJECTS ||--o{ PROJECT_MEMBERS : "制限する"
    PROJECTS ||--o{ STATUSES : "定義する"
    PROJECTS ||--o{ TICKET_TYPES : "定義する"
    PROJECTS ||--o{ TICKETS : "番号を付ける"
    PROJECTS ||--o{ SPRINTS : "運用する"
    TICKETS ||--o{ TICKETS : "親 / エピック / サブタスク"
    TICKETS ||--o{ COMMENTS : "スレッドを持つ"
    TICKETS ||--o{ TICKET_LINKS : "関連付く"
    TICKETS ||--o{ TICKET_WATCHERS : "ウォッチされる"
    TICKETS ||--o{ SPRINT_TICKET_HISTORY : "在籍区間を持つ"
    TICKETS ||--o{ ATTACHMENTS : "持つ"
    COMMENTS ||--o{ COMMENTS : "1 段の返信"
    COMMENTS ||--o{ ATTACHMENTS : "持つ"
    SPRINTS ||--o{ SPRINT_TICKET_HISTORY : "記録する"
    SPACES ||--o{ SPACE_MEMBERS : "権限を付与する"
    SPACES ||--o{ PAGES : "ツリーを保持する"
    PAGES ||--o{ PAGES : "ネストした親"
    PAGES ||--o{ PAGE_VERSIONS : "不変の履歴"
    PAGES ||--o{ PAGE_DRAFTS : "現在の下書き"
    PAGES ||--o{ PAGE_PERMISSIONS : "アクセス権を上書きする"
    PAGES ||--o{ PAGE_BACKLINKS : "導出されたリンク"
    PAGES ||--o{ PAGE_COMMENTS : "スレッドを持つ"
    USERS ||--o{ NOTIFICATIONS : "受け取る"
    USERS ||--o{ AI_CHATS : "非公開で所有する"
```

### テーブルのグループ

| ドメイン | スキーマファイル | 主なテーブル |
| --- | --- | --- |
| 識別情報 | `identity.ts` | `users`, `user_settings`, `sessions`, `login_codes`, `recovery_codes`, `invites`, `rate_limits` |
| ワークスペース | `workspaces.ts`, `announcements.ts` | `workspaces`, `memberships`, `stars`, `announcements` |
| プロジェクト | `projects.ts` | `projects`, `project_members`, `statuses`, `ticket_types`, `labels`, `project_fields`, `project_components`, `project_releases`, `project_templates`, `ticket_templates`, `saved_filters`, `api_tokens`, `integration_endpoints` |
| チケット | `tickets.ts` | `tickets`, `ticket_events`, `ticket_links`, `ticket_watchers`, `ticket_labels`, `checklists`, `worklogs`, `baselines`, `ticket_dev_links` |
| コメントと添付ファイル | `comments.ts`, `attachments.ts` | `comments`, `comment_reactions`, `attachments` |
| スプリント | `sprints.ts` | `sprints`, `sprint_ticket_history` |
| Wiki | `wiki.ts` | `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_reactions`, `page_permissions`, `page_backlinks`, `page_labels`, `page_templates` |
| 会議 | `meetings.ts` | `meetings`, `meeting_attendees`, `meeting_action_items`, `meeting_reminders` |
| 通知 | `notifications.ts` | `notifications`, `notification_prefs` |
| AI | `ai.ts`, `ai-chat.ts` | `workspace_ai_settings`, `ai_chats`, `ai_chat_messages`, `ai_chat_folders`, `ai_chat_files`, `ai_chat_references` |
| 個人用 | `todos.ts`, `day-plan.ts`, `notes.ts` | `todos`, `work_plan_items`, `work_sessions`, `notes` |
| フィードバック | `feedback.ts` | `feedback_posts`, `feedback_replies`, `feedback_votes`, `feedback_photos` |
| 管理／運用 | `admin.ts`, `settings.ts`, `api.ts`, `import.ts` | `admin_audit`, `instance_settings`, `webhook_subscriptions`, `webhook_deliveries`, `automation_rules`, `integration_deliveries` |

`meetings.previous_meeting_id`（一意、削除時は null）は会議を作成元の会議に結び付け、`meetings.series_id` はその一連の最初の会議の ID を保持します。次回の会議を作成しても元の行は更新されません。未完了でチケット化していないアクションアイテムは、元の項目を指す `carried_from_id`（一意）を付けてコピーされます。コピーのある元の項目は読み取り専用となり、件数から除外されます。`completed_at` は手動で完了にした日時を記録します。

## すべてのサービスが従う規約

| 項目 | ルール |
| --- | --- |
| **キー** | `uuid("id").primaryKey().defaultRandom()`。結合テーブルは複合主キーを使います。公開リソースに serial や整数 ID は使いません。 |
| **タイムスタンプ** | `timestamp(..., { withTimezone: true })` と `defaultNow()`。更新可能なテーブルには `set_updated_at()` トリガーが管理する `updated_at` があります。 |
| **メールアドレス** | `citext` カスタム型（`db/schema/citext.ts`）を使い、常に小文字で保存します。 |
| **リッチテキスト** | `jsonb` と、プレーンテキストの双子カラム（`description_text`、`body_text`、`content_text`）を**同一トランザクション内**で書き込みます。メンション、抜粋、通知、検索に使います。 |
| **順序付け** | `rank text COLLATE "C"`（`db/schema/rank.ts`）と `fractional-indexing` の `rankBetween()`（`lib/rank.ts`）。 |
| **論理削除** | `tickets`、`comments`、`pages`、`page_comments`、`attachments`、`worklogs` は `deleted_at` を使います。読み取り時は `isNull(deletedAt)` で絞り込み、アプリコードはこれらの行を物理削除しません。 |
| **外部キー** | 作成者・操作者への参照は `ON DELETE RESTRICT`、ワークスペース／プロジェクトの子レコードはカスケード削除です。ユーザーは削除せず無効化します。 |
| **複数行の書き込み** | サービス内のトランザクションで、本体の行を挿入／更新 → 導出された行（`ticket_events`、`page_backlinks`、通知）を書き込む → コミット、の順に実行します。 |

### 分数ランキングの動作例

`rankBetween(before, after)` は `generateKeyBetween` を呼び出し、隣り合う 2 つの値の間に辞書順のキーを生成します（ロケールをまたいでバイト順が安定するよう `COLLATE "C"` を使います）。ドラッグでは **1 行**だけを更新し、一覧全体の番号を振り直すことはありません。

```text
初期ランク（rank ASC の順）:
  A = "a0"      B = "a1"      C = "a2"

C を A と B の間に移動 → rankBetween("a0", "a1") = "a0V":
  A = "a0"      C = "a0V"     B = "a1"

新しい項目を先頭へ移動 → rankBetween(null, "a0") = "a0...":
  Z = "a0..."   A = "a0"      C = "a0V"     B = "a1"

クライアントから渡された不正なランクは isValidRank() で拒否する。
移動では隣り合う 2 件のランクをデータベースから読み取り、
クライアント側の描画一覧からは読み取らない。
```

これにより、バックログの順序、ボードの列順、メモのドラッグ並び替え、To-do、一日の計画の項目など、順序付き一覧が支えられています。

## データベースが強制するルール

トリガーと制約は、どのルートやスクリプトが行を書き込むかに関わらず効く最後の砦です。

```mermaid
flowchart LR
    subgraph Identity["識別情報とテナント境界のガード"]
        T1["memberships_no_system_admin"]
        T2["users_no_member_promotion"]
        T3["memberships_revoke_access"]
        T4["page_permissions_revoke_watch"]
    end
    subgraph Tickets["チケットの整合性"]
        T5["tickets_validate_parent<br/>tickets_validate_workspace"]
        T6["ticket_types_validate_children"]
        T7["tickets_resolved_at<br/>statuses_sync_resolved_at"]
        T8["ticket_labels_validate_project"]
        T9["relates リンクの<br/>正規順序 CHECK 制約"]
        T10["プロジェクトごとのアクティブスプリントは 1 つ<br/>（部分ユニークインデックス）"]
        T11["添付ファイルの単一親 CHECK 制約"]
    end
    subgraph Content["コンテンツの整合性"]
        T12["comments_validate_reply<br/>page_comments_validate_reply<br/>（最大深さ 1）"]
        T13["pages_validate_parent<br/>（ページを所属スペースのツリー内に保つ）"]
        T14["sprint_ticket_history_live_ticket"]
        T15["notes_title_length_check"]
        T16["notes_set_updated_at<br/>（タイトル／本文のみ）"]
    end
    DB[("PostgreSQL のトリガー<br/>と CHECK 制約")]
    Identity --> DB
    Tickets --> DB
    Content --> DB
```

主な動作:

- **階層の整合性:** `tickets_validate_parent`、`ticket_types_validate_children`、`tickets_validate_workspace` が `epic` / `epic_child` / `subtask` のルールを強制します。`pages_validate_parent` は Wiki ページを所属スペースのツリー内に保ちます。
- **解決日時:** `tickets_resolved_at` と `statuses_sync_resolved_at` が、解決状態をステータスカテゴリの変更と整合させます。
- **スレッドの深さ:** `comments_validate_reply` と `page_comments_validate_reply` は返信を 1 段に制限します。
- **スプリント履歴:** `sprint_ticket_history_live_ticket` が過去の在籍行を保護します。プロジェクトごとのアクティブスプリントは 1 つまでで、部分ユニークインデックスにより強制されます。
- **メモ:** `notes_set_updated_at` はタイトルまたは本文が変更されたときだけ発火するため、ドラッグによる並び替えでは表示日時が変わらず、保留中の保存の `expectedUpdatedAt` も無効になりません。
- **所属の整理:** `memberships_revoke_access` と `page_permissions_revoke_watch` は、アクセス権が取り消されたときに付与とウォッチを削除します。

## 検索インデックスとクエリのルール

```mermaid
flowchart LR
    Q["ユーザーのクエリ<br/>'ENG-42' / 'billing bug' / '請求書'"] --> R{"クエリの形は？"}
    R -- "プロジェクトキー + 番号" --> K["直接検索<br/>(projects.key, tickets.number)"]
    R -- "ラテン文字／一般テキスト" --> TSV["生成 tsvector<br/>(simple 設定) + GIN インデックス"]
    R -- "日本語の本文" --> ILI["ILIKE へのフォールバック<br/>pg_trgm GIN インデックス"]
    TSV --> SC["絞り込み条件<br/>（ワークスペース、プロジェクト、ACL、ステータス…）"]
    ILI --> SC
    K --> SC
    SC --> RES["有界な結果ウィンドウ<br/>権限確認済み"]
```

- 生成 `tsvector` 列（`simple` 設定）と GIN インデックスが全文検索を担い、`pg_trgm` インデックスは日本語本文を含む部分一致／`ILIKE` 検索を支えます。`citext` は大文字小文字を区別しないメールアドレスを扱います。
- `ENG-42` のようなチケットキーは全文検索ではなく、`(project.key, number)` への直接検索で解決します。
- 一覧は `(created_at, id)` または `rank` のカーソルでページングし、必要な列だけを選択し、結合または Drizzle のリレーショナルクエリで N+1 を回避します。
- ボード、バックログ、チケット、エピック、検索は有界なウィンドウを使います（1 画面あたり 50 チケット、1 プロジェクトあたり約 500 件のアクティブチケットに対応。完了した作業はアーカイブするか、より大きなプロジェクトは分割してください）。[09 — 検索、ナビゲーションと UI](09-search-navigation-ui.md) を参照してください。

## 次へ

コア機能は [05 — チケットとコラボレーション](05-tickets-and-collaboration.md) から始まります。
