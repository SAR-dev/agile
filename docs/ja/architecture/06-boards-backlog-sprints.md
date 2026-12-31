---
source: architecture/06-boards-backlog-sprints.md
source_hash: 2e529dcefc02ccc65077a5de63324ed2ab997e4706afbc23365827d26b3c2e17
---

# 06 — ボード、バックログとスプリント

計画は 2 つの考え方に支えられています。手動での順序付けのための**分数ランク**と、どのチケットがどのスプリントにどんな見積もりで入り、どう出ていったかを正確に記録するための **`sprint_ticket_history`** です。レポートはこの履歴とステータスイベントから算出され、現在のチケット項目から推測して再構築することはありません。

![ステータス列とドラッグ可能なカードを備えたカンバンボード](../../screenshots/07-board.png)

## ボードとバックログの分数順序付け

`rank text COLLATE "C"` に `fractional-indexing` のキーが入ります（`lib/rank.ts`、[04 — データモデル](04-data-model.md)）。ボードとバックログは `rank` 順に有界なウィンドウを読み込みます（1 画面あたり最大 50 チケット、1 プロジェクトあたり約 500 件のアクティブチケット）。

```mermaid
flowchart LR
    Drag["ユーザーがカードを<br/>隣り合う A と B の間にドロップ"] --> Fetch["隣り合う 2 件のランクを<br/>データベースから読み取る"]
    Fetch --> Calc["rankBetween(A.rank, B.rank)<br/>isValidRank() で検証"]
    Calc --> Update["UPDATE tickets SET rank = ...<br/>（移動時は statusId / sprintId も更新）"]
    Update --> Side["recordSprintJoin / recordSprintLeave<br/>ticket_events · revalidatePath"]
```

変更されるのはドラッグされた行だけで、他のチケットの番号が振り直されることはありません。チケット作成時には `UPDATE projects SET next_ticket_number = next_ticket_number + 1` が先にプロジェクト行のロックを取得するため、同時作成が直列化され、2 つのトランザクションが同じ末尾ランクを選ぶことはありません。

ボードのグループ化はステータス、担当者、優先度、エピック単位で行え、ボード上部にフィルターを配置します。バックログは今後の作業を順序付け、チケットをアクティブなスプリントへ移動します。保存済みビューとフィルターの状態は URL に保持されます（[09 — 検索、ナビゲーションと UI](09-search-navigation-ui.md) を参照）。

## スプリントのライフサイクル

```mermaid
stateDiagram-v2
    [*] --> planned: createSprint()<br/>sprint:create
    planned --> planned: updateSprint()<br/>（名前変更／日程変更）
    planned --> active: startSprint()<br/>sprint:start<br/>プロジェクトごとのアクティブスプリントは 1 つ
    active --> active: updateSprint()<br/>（名前変更／日程変更）
    active --> completed: completeSprint()<br/>sprint:complete<br/>繰り越し + 履歴を閉じる + outcome を記録
    planned --> [*]: deleteSprint()<br/>空の場合のみ
    completed --> completed: 読み取り専用<br/>（レポートと履歴）
```

- **プロジェクトごとのアクティブスプリントは 1 つ**までで、部分ユニークインデックスにより強制されます。さらに `UPDATE ... WHERE state = 'planned'` で確保し、`23505` の競合を明示的に処理するため、開始が競合した場合も開始に成功したスプリントの名前を返せます。
- 完了したスプリントは編集できず、開始済みのスプリントは削除できません。`deleteSprint()` は `DELETE` 文自身の中で状態と空であることを再確認するため、同時にチケットが入ってきても黙って取り残されることはありません。
- ワーカーの `sprint.cycles` がスプリントの自動サイクルを処理します（[10 — 通知とバックグラウンドジョブ](10-notifications-and-jobs.md) を参照）。

## `sprint_ticket_history`: レポートの真実の情報源

スプリントへの参加ごとに履歴行が始まり（`added_at`、`estimate_at_add`）、退出ごとに閉じられます（`removed_at`、`estimate_at_end`、`outcome`）。`lockSprintHistory()` はチケット単位のソート済みアドバイザリロック（`pg_advisory_xact_lock(hashtext('sprint-history:' || id))`）を取得するため、同時移動で未閉鎖行が 2 件残ったり、一括書き込みでデッドロックしたりしません。

```mermaid
flowchart LR
    subgraph Events["書き込み側"]
        J["チケットがスプリントに入る<br/>recordSprintJoin()"] --> H[("sprint_ticket_history<br/>チケットごとに 1 行の未閉鎖行<br/>（部分ユニークインデックス）")]
        M["チケットがスプリントから出る／アーカイブされる<br/>recordSprintLeave()"] --> H
        C["completeSprint()<br/>確保 + ロック + 集合単位のクローズ"] --> H
        S["ステータスカテゴリの変更<br/>(todo / in_progress / done)"] --> E[("ticket_events")]
    end
    H --> R1["バーンダウンとスコープ変更のグラフ"]
    H --> R2["コミットメントとベロシティ"]
    H --> R3["繰り越しと outcome の内訳<br/>completed · incomplete_to_backlog<br/>incomplete_to_sprint"]
    E --> R1
    E --> R4["累積フローとチームレポート"]
```

### `completeSprint()` が 1 つのトランザクションで行うこと

```mermaid
sequenceDiagram
    autonumber
    actor O as 呼び出し元 (sprint:complete)
    participant L as lib/sprints/lifecycle.ts
    participant DB as PostgreSQL トランザクション
    participant A as lib/automations/triggers.ts

    O->>L: completeSprint(destination = backlog | next_sprint | new_sprint)
    L->>DB: UPDATE sprints SET state='completed', completed_at=now()<br/>WHERE id=... AND state='active' RETURNING id
    Note over DB: 確保: 同時に実行される呼び出し元は 1 つだけ進む
    opt destination = next_sprint / new_sprint
        L->>DB: 対象を検証（または後続スプリントを作成）を tx 内で実行
    end
    L->>DB: lockSprintHistory(tx, candidateIds)<br/>その後 SELECT tickets ... ORDER BY id FOR UPDATE
    L->>DB: メンバーをスナップショット（ステータスカテゴリ、見積もり）
    L->>DB: 未完了チケットを targetSprintId または NULL（バックログ）へ移動
    L->>DB: 未閉鎖の履歴行を outcome 付きで集合単位で閉じる<br/>+ 未閉鎖行のないメンバーはバッチ挿入
    opt 対象スプリントへ繰り越した場合
        L->>DB: 未完了チケットに対して recordSprintJoin()<br/>（旧行を閉じた後に実行し outcome を保持）
    end
    DB-->>L: コミット（移動先スプリント + メンバースナップショット + 履歴が取り残されない）
    L->>A: fireSprintCompleted()
    A-->>O: CompleteSprintResult
```

チケット単位のアドバイザリロックはチケットの移動と**同じ順序**で取得され、参加するチケットは先に確保したスプリント行をロックするため、スナップショットと履歴の書き込みの間にチケットがスプリントやステータスを変更することはありません。

## 進捗ビューとレポート

| ビュー | データ源 |
| --- | --- |
| **ボード** | `rank` 順の有界なチケットをステータス／担当者／優先度／エピックでグループ化 |
| **バックログ** | 未割り当ての作業と今後のスプリントの作業を `rank` 順に表示 |
| **スプリント一覧とスプリント詳細** | `sprints`、`sprint_ticket_history`、ステータスイベント → バーンダウン、スコープ変更、コミットメント、ベロシティ |
| **エピックビュー** | `parent_id` と `ticket_types.parent_rule` によるチケット階層 |
| **ロードマップ** | 開始日／期限日、スプリント、リリースにわたるタイムライン |
| **リリースとプロジェクトカレンダー** | `project_releases`、`project_components`、`tickets.due_date` |
| **フロー／チーム／計画レポート** | ステータス遷移と `worklogs` |
| **ベースライン** | 現在のスコープと比較する `baselines` スナップショット |
| **トリアージ** | `tickets.in_triage`、トリアージ担当者のローテーション |

Oops typo "作业" (Chinese) — fix to "作業". Let me note and fix after writing.

## 会議とアクションアイテム

`meetings`、`meeting_attendees`、`meeting_action_items`、`meeting_reminders` はワークスペース単位で保持されます（任意のプロジェクトタグは絞り込み用であり、アクセス境界ではありません）。会議には**議題の Wiki ページ**を紐づけられ、アクションアイテムは `createWithin()` で**チケットに変換**できるため、新しいチケットは元の記録と同じトランザクションでコミットされます。ワーカーの `meeting.reminders` が間近なリマインダーを送信します（[10](10-notifications-and-jobs.md) を参照）。

![日付、種類、紐づいたプロジェクトを表示する会議一覧](../../screenshots/09-meetings.png)

## 次へ

[07 — Wiki と共通エディター](07-wiki-and-editor.md) では、ドキュメント、下書き、競合を考慮した公開について説明します。
