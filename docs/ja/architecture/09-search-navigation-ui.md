---
source: architecture/09-search-navigation-ui.md
source_hash: 2704519d0c0f2c48469d4e84434dc9dc142e952e4bbb628fd95b4b7c4f88c20f
---

# 09 — 検索、ナビゲーション、UI

ユーザーは 3 つの方法で作業を見つけます。常時表示のワークスペースシェルをブラウズする、`⌘K` でコマンドパレットを開く、あるいは `/w/[ws]/search` で JQL 風のフィルターを使う、です。検索結果はすべて、ページ読み取りと同じ `can()` ルールで権限確認されます。

## 検索パイプライン

```mermaid
flowchart TB
    Q["クエリ: 'ENG-42'、'billing bug'、<br/>'請求書 status:open'"] --> Parse["lib/search/query.ts<br/>parseSearchQuery()<br/>key: assignee: status: priority: label:<br/>sprint: type: release: component:<br/>parent: due: field_&lt;key&gt;: + 引用フレーズ"]
    Parse --> Shape{"主となる q 項は?"}
    Shape -- "チケットキー完全一致" --> Redirect["チケットへ直接リダイレクト<br/>（インポート済みの古い Jira キーも解決）"]
    Shape -- "テキスト + フィルター" --> Cond["lib/search/conditions.ts<br/>parsedConditions(): ワークスペース内での<br/>名前解決。不明 → sql false"]
    Cond --> Match["lib/search/service.ts globalSearch()"]
    Match --> TSV["生成 search_vector @@<br/>to_tsquery('simple', term:*)"]
    Match --> Tri["ILIKE 部分一致フォールバック<br/>（pg_trgm GIN インデックス、日本語本文）"]
    Match --> Key["(projects.key, tickets.number)<br/>直接検索"]
    TSV --> Gate["ワークスペース + 非アーカイブ<br/>+ projectVisibleSql / ページ ACL"]
    Tri --> Gate
    Key --> Gate
    Gate --> Rank["ticketRankSql: key 4 + title 2<br/>+ body 1 + ts_rank"]
    Rank --> Out["並び替え (relevance|updated|created|due|priority)<br/>+ カーソル + スニペット + highlightTerms"]
```

- 生成済みの保存列 `search_vector tsvector`（`db/migrations/0002_custom_objects.sql`）はチケット／ページのタイトルに重み `A`、本文に `B` を付け、GIN インデックスがあります。`pg_trgm` の GIN インデックスが、日本語テキストを一致させる `ILIKE` フォールバックを支えます。
- `toTerms` はクエリを最大 8 語、各 40 文字に制限し、`term:*` を `&` で結合します。
- `assertCan("ticket:view")` が検索をゲートします。フィルター値はワークスペース内で解決されるため、別テナントを探ることはできず、不明な名前は存在を漏らさず `false` として解決されます。
- 会議はタイトル、成果、アクションアイテムのラベルで検索され、チケット専用の JQL フィルターがある場合は結果から除外されます。

## コマンドパレットとキーボードナビゲーション

`⌘K` / `Ctrl+K` で `CommandCenter`（`components/shell/command-center.tsx`）が開きます。

```mermaid
sequenceDiagram
    actor U as ユーザー
    participant CC as CommandCenter
    participant A as app/actions/search.ts
    participant S as lib/search/service.ts

    U->>CC: ⌘K、/、C、E、または G コード（1200 ms 以内）
    Note over CC: コード: チケット作成、編集依頼、<br/>プロジェクト / ボード / バックログ / Wiki へ移動...
    U->>CC: クエリ入力（150 ms debounce）
    CC->>A: paletteSearchAction()<br/>（順序ガードが古い応答を破棄）
    A->>S: globalSearch(上限 6/6/6,<br/>件数やスニペットなし)
    S-->>CC: チケット · ページ · アクション
    CC-->>U: 静的アクション付きのグループ化パレット<br/>+ 遅延読み込みの CreateTicketDialog / ShortcutsDialog
```

## シェル、レイアウト、デザインシステム

`WorkspaceShell`（`components/shell/workspace-shell.tsx`）は `app/w/[ws]/layout.tsx`、`app/account/layout.tsx`、`app/admin/layout.tsx`、`app/notes/layout.tsx` によって描画され、レール、サイドバー、トップバー、通知ベル、コマンドパレットが **画面遷移をまたいで維持** されます。デスクトップ専用シェルです。`components/shell/nav-items.ts` がレールとサイドバーの全項目（ラベルキー、アイコン、アクティブ判定ルール）を唯一管理します。文字列キーのアイコンマップや先頭文字のフォールバックは作らないでください。

```mermaid
flowchart LR
    subgraph Persistent["AppShell（layout）"]
        Rail["レール<br/>（プロジェクト、検索、Wiki、<br/>会議、一日の計画）"]
        Sidebar["サイドバー<br/>（プロジェクトナビ / ページツリーのスロット）"]
        Topbar["トップバー<br/>（パンくずスロット、言語、<br/>テーマ、ベル、アカウントメニュー）"]
        Palette["CommandCenter (⌘K)"]
    end
    subgraph Area["ルートのコンテンツ"]
        Page["page.tsx<br/>ShellBreadcrumb から始まる"]
        Sus["loading.tsx / Suspense<br/>ShellSkeleton / AreaLoading"]
        Dock["ShellDock / ShellFullScreen<br/>（チャット、サイドシート）"]
    end
    Persistent --> Area
```

| 観点 | ルール | ソース |
| --- | --- | --- |
| **ウォームペーパー（Warm Paper）** | ライト・ダーク・システム各テーマのトークンは `app/globals.css` にあり、コンポーネントはトークンクラスのみ使用（`dark:` クラスや直接の 16 進数色は不可）、コントロール 32 px、角丸 8 px、IBM Plex Sans/Mono + CJK システムスタック。色はステータス、優先度、タイプの表現に限定 | `app/globals.css`、`.claude/skills/design-system/SKILL.md` |
| **Showcase 優先** | 新しい UI コンポーネントは、どのルートでも使う前に静的バリエーションとデモデータで `/showcase` から始める | `app/showcase` |
| **ストリーミング** | ストリーミング対象のセグメントには `loading.tsx` のスケルトンを置き、レイアウトでは参照を `Suspense` と `ShellSkeleton` で包み、新しいシェルエリアは `AreaLoading` のパス一覧に追加する | `app/loading.tsx`、`app/w/loading.tsx` |
| **UI プリミティブ** | `ResizeHandle` と `useResizableWidth` を含む、手保守の shadcn スタイルコンポーネント | `components/ui/*` |
| **i18n** | `next-intl` と `messages/en.json`・`messages/ja.json`。ロケールは `userSettings.locale` → `NEXT_LOCALE` → `Accept-Language` → `en` の順に解決。`pickMessages` がセグメントごとに名前空間でカタログを切り出し、`scripts/check-i18n.ts` が対称性を検査 | `i18n/*`、`messages/*` |
| **PWA** | `app/manifest.ts` は実行時のブランディングを使う。`public/sw.js` は **インストール可能性 / オフラインシェルのみ** を担い、`/offline.html` とアイコンをプリキャッシュし、`/_next/static/` は cache-first、ナビゲーション・RSC・アクション・API は network-only とする — ワークスペースデータはオフラインでキャッシュしない | `app/manifest.ts`、`public/sw.js` |

`RootLayout`（`app/layout.tsx`）は、セルフホストの `@fontsource` IBM Plex フォント、`NextIntlClientProvider`、`BrandingProvider`、`AnnouncementBanner`、`Toaster`、`ActionErrorGuard`、本番用の `ServiceWorkerRegister` を接続します。

## 次へ

[10 — 通知とバックグラウンドジョブ](10-notifications-and-jobs.md) では、書き込みがコミットされた後に起きるすべての処理を説明します。
