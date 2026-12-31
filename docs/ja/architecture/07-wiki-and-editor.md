---
source: architecture/07-wiki-and-editor.md
source_hash: 42d39ea63257058280c1c4efd3b709a5f1658391e5aea06ac1979aa168a4e551
---

# 07 — Wiki と共通エディター

Wiki のコンテンツは**スペース**の中に置かれ、ネストしたページ、ACL、下書き、不変の版履歴、復元、テンプレート、ラベル、バックリンク、リアクション、アンカー付きコメントを備えます。アプリ内のすべてのリッチテキスト画面（チケットの説明、Wiki ページ、コメント、プライベートなメモ）は同じ TipTap 拡張機能一覧と `.wiki-prose` スタイルを共有し、**ケイパビリティプリセット**だけが異なります。

![タイトル、書式付き本文、ページ操作を備えた Wiki ページ](../../screenshots/10-wiki-page.png)

## スペース、ACL、ページツリー

```mermaid
flowchart LR
    Owner["ワークスペースオーナー"] --> Admin["effectiveSpaceAccess = admin<br/>すべてのページ"]
    Member["ワークスペースメンバー"] --> PageGrant{"ページに inherit_space_access = false があり<br/>page_permissions の付与があるか？"}
    PageGrant -- はい --> Exact["明示的な付与<br/>none | view | edit | admin"]
    PageGrant -- いいえ --> SpaceGrant["space_members.memberAccess<br/>?? spaces.defaultAccess"]
    Exact --> Check{"can() の確認:<br/>page:view / page:edit / space:access"}
    SpaceGrant --> Check
    Check --> Tree["ツリー、リンク、マクロ、ラベル、スター用に<br/>ワークスペース単位の ACL クエリを 1 回バッチ実行<br/>(lib/wiki/page-visibility.ts canRead)"]
```

| 実効アクセス | `page:view` | `page:edit` | `space:access` |
| --- | --- | --- | --- |
| `none` | 不可 | 不可 | 不可 |
| `view` | 可 | 不可 | 不可 |
| `edit` | 可 | 可 | 不可 |
| `admin` | 可 | 可 | 可 |

`setPagePermissions()` は `pg_advisory_xact_lock(hashtext('page-acl:' || pageId))` を取得し、付与をワークスペースメンバーのみで置き換えます。付与の削除時には `page_permissions_revoke_watch` によってウォッチも削除されます。

ページは分数 `rank` を持つネストしたツリーを形成し、`pages_validate_parent` がページを所属スペース内に保ちます。ページの移動ではスペースに対するアドバイザリロックを取り、`isAncestorOf()` で循環を拒否します。**300 ページを超える**と（`TREE_NAV_LAZY_THRESHOLD`）、サイドバーは軽量な 2 階層のツリーを送り、展開時に子要素を取得します（1 ノードあたり 250 バイトの予算）。`getPage()` は閲覧数を日単位で記録し、先祖のパンくずを先祖ごとの ACL チェックで解決し、関連チケット（プロジェクトの閲覧権限で絞り込み）、下書きの状態、検証状態を解決します。

**テンプレート**（`lib/wiki/templates.ts`）: 変更不可のグローバル組み込み 6 種類（`workspace_id = NULL`、`is_builtin = true`：会議メモ、スプリント振り返り、仕様書、決定記録、ハウツーガイド、リリースノート）に加え、**ワークスペース全体**で共有されるカスタムテンプレートがあります（スペース単位ではありません）。作成・編集・削除、およびページからのテンプレート保存には `workspace:manage` が必要で、スペース設定にはそのワークスペースのテンプレート一覧が表示されます。

## 1 つのエディター、3 つのケイパビリティプリセット

`components/wiki/editor/capabilities.ts` がプリセットとホスト側のケイパビリティを定義します:

```mermaid
flowchart TB
    subgraph Presets["プリセット（画面で許可される機能）"]
        Full["full<br/>Wiki ページとチケットの説明<br/>見出し、リスト、メンション、#KEY チップ、<br/>ページリンク、メディア、図、マクロ"]
        Notes["notes<br/>書式のみ<br/>アップロードや埋め込みは不可"]
        Comment["comment<br/>簡易な書式 + メンション"]
    end
    subgraph Host["ホスト側のケイパビリティ（配備／コンテキストが有効にする機能）"]
        H1["upload"]
        H2["searchTickets · searchMembers · searchPages"]
        H3["fetchLinkEmbed"]
        H4["ai"]
    end
    Full --> FE["featureEnabled(feature)<br/>= プリセットに機能が含まれ<br/>かつ必要なホスト側ケイパビリティが有効"]
    Notes --> FE
    Comment --> FE
    H1 --> FE
    H2 --> FE
    H3 --> FE
    H4 --> FE
    FE --> UI["ツールバーとメニューは無効なボタンを描画せず<br/>操作を隠す"]
```

すべてのコンテンツはサーバー側で `lib/editor/validate-content.ts`（`checkContentJson`: 深さ ≤ 20、ノード数 ≤ 4000、テキスト ≤ 20000 文字、JSON ≤ 400K 文字、安全な href、画像は添付ファイルのみ）により検証されます。Wiki のスキーマではさらに `pageLink`、`tocMacro`、`childPagesMacro` を許可します。マクロは**データを保持せず**、目次マクロと子ページマクロは属性を持たないアトムとして描画時に導出されます。

## 下書きと競合を考慮した公開

編集では下書きを自動保存します（1,500 ms のデバウンス、順序付き保存）し、`baseVersionId` と `premergeContentJson` を保持します。公開は `base`、`current`、`yours` による **Git 形式の 3 方向マージ**で（`lib/wiki/merge.ts`）、ページごとに `pg_advisory_xact_lock(hashtext(page.id))` で直列化されます。

```mermaid
flowchart TD
    Pub["publishAction(title, contentJson, baseVersionId, force?)"] --> Lock["SELECT pg_advisory_xact_lock(hashtext(page.id))"]
    Lock --> Fresh["現在の currentVersionId、タイトル、本文を再読み込み"]
    Fresh --> Force{"force = true か？"}
    Force -- はい --> Commit["commitVersion(max+1)"]
    Force -- いいえ --> Base{"base == current か？"}
    Base -- はい --> Commit
    Base -- いいえ --> LCS["mergeWikiDocs(base, current, yours)<br/>LCS で両側のブロックを整列<br/>stableStringify による構造的等価比較<br/>(MAX_LCS_CELLS = 4,000,000)"]
    LCS --> Seg["整列したセグメントごとに mergeSegment:<br/>片側のみの変更 → 採用<br/>同一の変更 → まとめる<br/>両側のみの追加 → 連結<br/>同じ箇所への異なる編集 → 競合パネル"]
    Seg --> Conflict{"conflictBlocks はあるか？"}
    Conflict -- はい --> KeepDraft["公開者の下書きを統合後の本文で保持し<br/>新しい baseVersionId<br/>+ premergeContentJson を設定<br/>→ UI に ConflictBanner を表示"]
    Conflict -- いいえ --> Commit
    Commit --> Version["INSERT page_versions（不変）<br/>UPDATE pages: title、current_version_id、<br/>content_text、updated_at"]
    Version --> Derive["同一トランザクション内:<br/>syncTicketRefs · syncPageBacklinks"]
    Derive --> Post["コミット後:<br/>firePagePublished · notifyPageMentions<br/>notifyPageWatchers（v1 は published、それ以外は updated）"]
```

### 例: 2 人の編集者、1 つのベース

```text
base    [ Intro, "A: 旧リリースノート",   "B: ロードマップ", Footer ]
current [ Intro, "A: 春のリリースノート","B: ロードマップ", Footer ]   (編集者 1)
yours   [ Intro, "A: 旧リリースノート",   "B: ロードマップ", "C: FAQ" ] (編集者 2)

mergeWikiDocs の出力:
  [ Intro, "A: 春のリリースノート", "B: ロードマップ", "C: FAQ", Footer ]
  conflictBlocks = 0  →  両方の編集が統合され、新しい版が 1 件コミットされる。

2 人の編集者がブロック A を異なる内容に変更した場合:
  [ Intro, panel{ "現在の版": ..., "あなたの版": ... },
    "B: ロードマップ", "C: FAQ", Footer ]
  conflictBlocks = 1  →  手動解決のため競合パネルを表示する。
  「上書き」は premergeContentJson を復元し、force: true で再公開する。
```

タイトルの競合は単純なルールに従います。受信したタイトルが `base.title` と等しければ `fresh.title` を採用し、両側で異なる変更がされていれば `fresh.title` を採用して `titleConflict` を設定します。**復元**（`restoreVersion`）は古いタイトルと本文を `max(version_number) + 1` へコピーするため、履歴は追記のみとなり、バックリンクも同一トランザクション内で再同期されます。

## ページリンクは対象 ID のみを保存する

```mermaid
sequenceDiagram
    autonumber
    participant Node as "content JSON 内の pageLink ノード"
    participant Resolve as lib/wiki/page-links.ts resolvePageLinks()
    participant DB as PostgreSQL
    participant Reader as 閲覧者

    Node->>Resolve: 対象ページの UUID のみ<br/>（タイトル、href、アクセス状態は保存しない）
    Resolve->>DB: ワークスペース単位のバッチクエリ 1 回（≤ 1000 ids）
    DB-->>Resolve: {ok: 閲覧可能な場合のみ title、<br/>restricted、deleted、missing}
    Resolve-->>Reader: タイトルまたは安全なプレースホルダーを描画
    Note over DB: syncPageBacklinks() は版のコミット<br/>トランザクション内で page_backlinks を書き換える
```

保存されたコンテンツには対象 ID しか含まれないため、**名前の変更や移動でリンクが壊れることはなく**、保存済みドキュメントに権限のないページタイトルが漏れることもありません。`listPageBacklinks` は対象側と起点側の両方の ACL を確認します。`syncTicketRefs` はワークスペース内の `KEY-N` 参照を解決し、Wiki ↔ チケットのリンクを有効に保ちます。

## コメント、リアクション、ラベル、レビュー

ページのコメント（`page_comments`、`page_comment_reactions`）はチケットのスレッドと同様に、開閉、1 件の固定要約、1 段の返信、キーセットページングを備え、さらにインラインのアンカー付きコメントのために `anchor_json` / `anchor_version_id` に対応します。ページのラベル、スター、ウォッチャー、リアクション、検証状態、古いページのレビュー（`lib/wiki/stale.ts`、7 日間の重複排除）がスペースのツールを補完します。

## 次へ

[08 — 添付ファイルとメディア](08-attachments-and-media.md) では、ファイル、画像、動画の扱いを説明します。
