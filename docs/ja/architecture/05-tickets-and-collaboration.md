---
source: architecture/05-tickets-and-collaboration.md
source_hash: 6cf9ecf4df0c5bea755f1fce5abc40ff39302cbf69ad5c2b530bdaaceb10c558
---

# 05 — チケットとコラボレーション

チケットは `ENG-42` のように番号が付いたひとつの作業の単位です。チケットのページは、項目、リッチテキストの説明、コメント、リンク、ウォッチャー、添付ファイル、チェックリスト、作業ログ、アクティビティ履歴をまとめて扱う唯一の場所です。チケットの全画面とサイドシートは同じローダー（`lib/tickets/view-data.ts`）と同じコンポーネントを共有するため、2 つの画面の表示がずれることはありません。

![チケット詳細: 項目、説明、アクティビティとコメント](../../screenshots/06-ticket-detail.png)
![フィルター、ステータスバッジ、作成ボタン付きのチケット一覧](../../screenshots/05-ticket-list.png)

## チケットの作成: 番号割り当てとトランザクションの順序

チケット番号は、シーケンスや独立したカウンターサービスではなく、**作成トランザクション内**で割り当てられます。

```mermaid
sequenceDiagram
    autonumber
    actor U as ユーザー（または /api/v1 の呼び出し元）
    participant A as app/actions/tickets.ts
    participant C as lib/tickets/create.ts
    participant DB as PostgreSQL（トランザクション）
    participant FX as 副作用

    U->>A: createTicketAction(projectKey, title, ...)
    A->>A: Zod による解析 → requireCtx() → assertCan("ticket:create")
    A->>C: create(ctx, workspaceId, input)
    C->>DB: プロジェクト、ステータス、チケットタイプを解決
    opt テンプレートが選択された場合
        C->>DB: loadTemplateForCreate() が type、<br/>description、チェックリスト、カスタム値を<br/>呼び出し元の明示的な入力の下でマージ
    end
    opt API トークン + project.triageEnabled
        C->>DB: triageRotationIndex をインクリメント<br/>次の有効なトリアージ担当者を選択 → inTriage = true
    end
    C->>DB: validateParent / validateLabels /<br/>validateRefs / validateCustomValues
    C->>DB: UPDATE projects SET next_ticket_number = next_ticket_number + 1<br/>RETURNING next_ticket_number - 1
    Note over DB: この UPDATE がプロジェクト行のロックを取得し、<br/>同時作成を直列化するため、番号と末尾ランクの<br/>両方が一意で欠番なしになる
    C->>DB: SELECT last rank FROM tickets WHERE project_id = ...<br/>rank = rankBetween(last.rank, null)
    C->>DB: INSERT tickets (descriptionJson + descriptionText,<br/>status、assignee、reporter、sprintId、estimate...)
    C->>DB: writeCustomValues、スプリント履歴の参加記録、<br/>ticket_labels、ticket_watchers<br/>（手動 → 担当者 → 報告者、最初の理由が優先）、<br/>ticket_checklist_items、"created" ticket_event
    DB-->>C: コミット
    C->>FX: テンプレートのサブタスク、読み戻し、<br/>notifyTicketMentions()、fireTicketCreated()
    FX-->>U: TicketDetail / ActionResult
```

サブタスクは明示的に指定しない限り親のスプリントを引き継ぎますが、**完了済みの**スプリントは引き継ぎません。`createWithin()` を使うと、別の機能（たとえば会議のアクションアイテムの変換）が自分のトランザクション内でチケットを作成でき、`finishCreate()` がコミット後の副作用を実行します。

## 項目、タイプ、階層、ワークフロー

| 領域 | 実装 |
| --- | --- |
| タイプとステータス | ワークスペースで管理する `ticket_types`（`task`、`bug`、`story`、`epic`、`subtask`）と `category`（`todo`、`in_progress`、`done`）を持つ `statuses`。`descriptionJson` + `descriptionText` の双子カラムを同一トランザクション内で書き込み |
| 項目 | 担当者、報告者、優先度、ラベル、見積もり、開始日／期限日、コンポーネント、リリース、親／スプリント、`project_fields` のカスタム値（テキスト、数値、選択、ユーザー、日付、チェックボックス）。`validateCustomValues(..., { requireAll: true })` で検証 |
| 階層 | `parentRule` が `epic`、`epic_child`、`subtask` を区別します。`lib/tickets/validate.ts` と DB トリガー `tickets_validate_parent`、`ticket_types_validate_children`、`tickets_validate_workspace` |
| ワークフロールール | 移動時の遷移チェック、必須項目、ブロッカーの強制（`lib/tickets/move.ts`、`lib/tickets/blockers.ts`） |
| ブロッカー | 正規形の `type = 'blocks'` を持つ `ticket_links` 行。`listOpenBlockers()` は論理削除されておらず Done でもない起点を探します。未解消のブロッカーがあっても Done に確定できるのはプロジェクトリード（ワークスペースオーナーまたは登録済みリード）だけで、`ticket:overrideBlocked` を呼び出します。`visibleBlockers()` は表示するキー／タイトルの一覧を呼び出し元が閲覧できるプロジェクトに絞りますが、**強制**ではすべての未解消ブロッカーを数えます |
| テンプレート | `ticket_templates` がタイプ、説明、チェックリスト、カスタム項目の初期値を与え、親のコミット後にサブタスクを作成します |
| 保存済みフィルターと CSV | `saved_filters` と一覧の絞り込み（`lib/tickets/filter-model.ts`、`page-filters.ts`）、CSV エクスポート |
| ベースライン | 時系列でスコープや状態を比較するための `baselines` スナップショット |

### アーカイブで子チケットが取り残されることはない

`archiveInTx()`（`lib/tickets/archive.ts`）は `lockProjectHierarchy` の下で行う論理削除（`deleted_at`）です:

```mermaid
flowchart LR
    Start["チケットをアーカイブ"] --> Lock["lockProjectHierarchy(tx, projectId)<br/>（同時サブタスク挿入をブロック）"]
    Lock --> Sub{"生存中のサブタスク<br/>(parentRule = subtask) はあるか？"}
    Sub -- はい --> Refuse["ValidationError:<br/>先にサブタスクを切り離す"]
    Sub -- いいえ --> Leave["recordSprintLeave(tx, ticketId)<br/>スプリント履歴の在籍区間を閉じる"]
    Leave --> Detach["他の生存中の子ごと:<br/>parentId = null + parentId のアクティビティイベント"]
    Detach --> Soft["tickets.deleted_at = now()<br/>+ deleted のアクティビティイベント"]
```

削除されたチケットは `rank` を保持するため、親を復元しても切り離された子が黙って再接続されたり、バックログの並びが入れ替わったりすることはありません。

## チケットリンクと開発リンク

`RELATION_STORAGE`（`lib/tickets/links.ts`）は、ユーザーが選んだ関係を正規形の行に正規化します:

| ユーザーが選択 | 保存される行 | 逆方向の表示 |
| --- | --- | --- |
| `blocks`（ブロックする） | `(self → other, blocks)` | `is blocked by`（ブロックされている） |
| `is blocked by`（ブロックされている） | `(other → self, blocks)` | `blocks`（ブロックする） |
| `relates to`（関連する） | `(self → other, relates)` | `relates to`（関連する。正規順序 CHECK 制約が重複ペアを防止） |
| `duplicates` / `is duplicated by`（重複／重複されている） | 正規形の `duplicates` 行 | 逆方向のラベル |

再帰 CTE `blocksPathExists` は `UNION`（循環安全）で `blocks` の辺をたどり、依存関係の循環を生むリンクを拒否します。`ticket_dev_links` は紐づいたブランチ、コミット、プルリクエストを記録し、`removed_at` によりリンク解除が後続の受信イベントに対しても永続します（[12 — 連携、Webhook と自動化](12-integrations-and-automations.md) を参照）。

## トリアージとアクティビティ履歴

- **トリアージキュー:** `triageEnabled` が有効なプロジェクトで API トークンから作成されたチケットはキューに入り（`inTriage = true`）、`project.triageAssigneeIds` を無効な担当者を飛ばして順番に割り当てます。受諾と延期には `ticket:edit`、却下または統合にはチケットのアーカイブが必要なため `ticket:delete` が必要です（`lib/tickets/triage.ts`）。
- **アクティビティ:** `ticket_events` が項目変更、ステータス遷移、リンク、添付ファイル、アーカイブのイベントを記録します。チケットのクローズ・再オープン・固定・固定解除のコメントイベントは、ホームとプロジェクトのアクティビティフィードから除外され、通知を過密にしないようにしています。
- **共通ビュー:** `lib/tickets/view-data.ts` が全画面とサイドシートの両方に、アクティビティ、関係、コメントスレッドを含めてデータを提供します。

## コメントスレッド、リアクション、チェックリスト、作業ログ

```mermaid
erDiagram
    TICKETS ||--o{ COMMENTS : "ルートスレッド"
    COMMENTS ||--o{ COMMENTS : "1 段の返信"
    COMMENTS ||--o{ COMMENT_REACTIONS : "絵文字リアクション"
    PAGES ||--o{ COMMENTS : "ページのスレッド"
    TICKETS ||--o{ CHECKLIST_ITEMS : "ランク付き項目"
    TICKETS ||--o{ WORKLOGS : "作業時間"
    COMMENTS ||--o{ ATTACHMENTS : "任意のファイル"
```

**スレッド**（`lib/comments/*`。チケットと Wiki ページで共有）:

- ルートコメントは `resolved_at` で閉じ、返信によって再開できます。既定の一覧は**固定された要約**、未解決のスレッド、および `closedCount` を返します。閉じたスレッドは開示を開いたときに別のページング付き読み取りで取得します。
- オブジェクトごとに 1 件のルートコメントを要約として固定できます（`pinned_at`、`pinned_by`）。固定時は親行をロック（`FOR UPDATE`）して同時固定の衝突を防ぎ、固定済みコメントを閉じたり削除したりすると固定が解除されます。
- 返信の深さは `comments_validate_reply` / `page_comments_validate_reply` により 1 段に制限されています。
- `@` メンションは `bodyText` から解析され（`lib/mentions`、`lib/comments/mentions.ts`）、通知前に閲覧者のアクセス権が確認されます。コメントの編集では**新たに追加されたメンション**のみに通知します。
- リアクションは `comment_reactions` に保存され、リアクションの切り替えでは通知を作成しません。

**チェックリストと作業ログ:** `ticket_checklist_items` は分数 `rank` を使い、`worklogs` は作業量を記録して論理削除（`deleted_at`）されるため、履歴が保たれます。

## 通知と自動化の副作用

本体の書き込みがコミットされた後、チケットイベントは次のように広がります:

- `lib/notifications/bus.ts` → アプリ内通知の行（担当者、ウォッチャー、メンション先、親コメントの作成者）。操作者本人やアクセス不可能なリソースは除外されます。
- `lib/automations/triggers.ts` → 条件に一致する自動化ルール（[12](12-integrations-and-automations.md) を参照）。
- `lib/jobs/*` → 設定に応じたメールまたはダイジェストのジョブ（[10](10-notifications-and-jobs.md) を参照）。
- `revalidatePath()` → キャッシュ済みページの再検証。

## 次へ

[06 — ボード、バックログとスプリント](06-boards-backlog-sprints.md) では、これらのチケットがどのように順序付け、計画され、レポートされるかを説明します。
