---
source: architecture/14-testing-operations.md
source_hash: 0bc08771c982ae3fad44000b34fb0ff0075575b605fbab2ec446226687383c48
---

# 14 — テスト、モック API、運用

このアーキテクチャは**実インフラ**に対して検証されます。Vitest は専用の Postgres データベースと RustFS バケットを使い（データベースのモックはなし）、Playwright はシード済みデータ、Mailpit、ワーカーを備えた本番ビルドを使い、CI はスキーマ、マイグレーション、書式、型、カバレッジ、Docker イメージのスモークテスト、Compose によるバックアップ／リストアの往復確認を行います。

## テストのピラミッドとチェック

```mermaid
flowchart TB
    E2E["Playwright (pnpm e2e)<br/>ローカル専用: 本番ビルド + シード済み app_e2e<br/>+ Mailpit + worker"]
    Int["Vitest (pnpm test)<br/>実 app_test Postgres + RustFS<br/>tests/global-setup.ts がマイグレーションを適用<br/>tests/factories/*: createUser, createWorkspace,<br/>createProject, createTicket, createSprint, resetTestDb"]
    Unit["単体 / 純粋ロジック<br/>lib/rank, Wiki マージ, トークン上限,<br/>レポート集計, URL ガード"]
    Contract["静的・契約ゲート<br/>Biome · tsc --noEmit · マイグレーション／スキーマ検査<br/>コード健全性チェック · 依存関係監査 · i18n 対照"]
    E2E --> Int --> Unit
    Contract -. "すべての PR で CI が実行" .-> Int
```

認可テストは固定のパターンに従います: **未認証の拒否、別ワークスペースへの 404、メンバー／オーナーの挙動、不正な入力**。カバレッジは V8 を使い、パスごとのラチェットと README のテスト統計表に連動する JSON レポーターを備えます。

| コマンド | 必要なもの | 目的 |
| --- | --- | --- |
| `pnpm biome ci .` | — | 書式と lint |
| `pnpm tsc --noEmit` | — | 型チェック |
| `pnpm test --coverage` | 開発スタック + `app_test` データベース | Vitest の結合・単体テストスイート |
| `pnpm build` | — | 本番ビルド |
| `pnpm e2e` | ポート 4000 の本番ビルド、Mailpit、`pnpm seed:base` | Playwright ブラウザスイート（ローカル専用） |
| `pnpm screenshots` | `pnpm exec playwright install chromium` で Chromium | `scripts/screenshots.ts` の全ルートを 1280×900 で撮影 |

スクリーンショットは `scripts/update-user-guide-tutorial.mjs --from-screenshots` を通じて英語・日本語両方の図解チュートリアルに反映されます。単体テスト、e2e、スクリーンショットジョブが共有する**開発用シードフィクスチャは 1 つ**で、その正確な行数は `tests/demo/base-seed.test.ts` で固定されています。

## 読み取り専用のモックフィクスチャ API

```mermaid
flowchart LR
    Demo["デモ · スクリーンショットジョブ · テスト"] --> Route["/api/mock/[...path] GET<br/>ALLOW_MOCK_API=1 でない限り本番では 404"]
    Route --> API["lib/mock/api.ts mockApi()"]
    API --> Data["lib/mock/data/*<br/>+ lib/mock/types.ts"]
    API --> Alias["エイリアス: demo→acme · DEMO→ENG · DOCS→AUTH"]
    Route --> AI["/api/mock/ai/v1/chat/completions"]
    Docs["docs/mock-api.md のエンドポイント一覧"] -. "tests/mock-api.test.ts と<br/>tests/mock-route.test.ts が検証" .-> Route
```

モックは独立したサーバープロセスを持たない**読み取り専用のフィクスチャ面**です。製品画面は Postgres を使います。文書化されたすべてのエンドポイントがテストで検証されており、未知のワークスペース／未知のキーの 404 や空のケースも含まれます。意図的に除外されているもの: すべての変更操作、JQL 解析、会議のアクション項目と詳細ビュー、個人用 To-do、一日の計画、チームビュー、保存済み AI チャット、フィードバックボード、個人用 `.ics` フィード、および [`AGENTS.md`](../../../AGENTS.md) に記載の既知のギャップ（チケットの関連／アクティビティ、バーンダウン系列、Wiki のコメント／リアクション／バックリンク、通知設定、ワークスペース AI 設定のフィクスチャ、アカウントの 2FA 項目）。

## ヘルス、マイグレーション、リリース

`/api/health` は外部からの稼働監視対象です。IP レート制限 60/分のうえで、`SELECT 1`、マイグレーション件数（`drizzle.__drizzle_migrations` と `_journal.json` の比較）、ストレージバケット（`ensureBucket`、2.5 秒のタイムアウト）を並列に検査します。`Cache-Control: no-store` 付きで `200 {status:"ok"}` または `503 {status:"unavailable", checks}` を返します。ワーカーの生存確認は別です（30 秒ごとのハートビートファイル）。`/admin/health` ではさらに pg-boss のジョブ状態別件数と RustFS の `/minio/health/live` を追加します。

```mermaid
timeline
    title リリースと 2 日目以降の運用
    section ビルド
        CI ゲート : 依存関係監査 + Biome + tsc : マイグレーションとスキーマ : Vitest + カバレッジ
        公開 : ghcr.io/OWNER/REPO:TAG + :latest : /deploy の配備バンドル
    section デプロイ
        1 回限りのマイグレーションコンテナ : node migrate.js (アプリ起動時には実行しない)
        再起動 : 新しいイメージで app + worker
        任意 : scripts/deploy-blue-green.sh (切り替え時の破壊的マイグレーションは禁止)
    section バックアップ
        毎夜 : ホスト側でスケジュールする pg_dump + RustFS 同期
        毎月 : 検証用環境へのリストア確認
        ロールバック : 前のイメージ + 対応するマイグレーション状態 (ランブックを参照)
```

マイグレーションは **`app` と `worker` を再起動する前に 1 回限りのコンテナで手動適用**します。アプリ起動時の自動マイグレーションに依存しないでください。適用済みのマイグレーションを書き換えることはなく、変更は前方へのマイグレーションで行います。破壊的な変更には人のレビューが必要で、ブルー／グリーン切り替え時には禁止されています。

## 変更を始める場所

| 変更 | 開始場所 |
| --- | --- |
| 新しいページやルート | `app/w/[ws]/...`、`components/shell/nav-items.ts`、`scripts/screenshots.ts`、モック API の確認 |
| チケットの挙動 | `lib/tickets/*`、`components/tickets/*`、[05](05-tickets-and-collaboration.md) |
| スプリントまたはランキングのロジック | `lib/sprints/*`、`lib/rank.ts`、[06](06-boards-backlog-sprints.md) |
| Wiki またはエディター | `lib/wiki/*`、`components/wiki/editor/*`、[07](07-wiki-and-editor.md) |
| 添付ファイルまたはメディア | `lib/attachments/*`、`lib/images/*`、`lib/videos/*`、`worker.js`、[08](08-attachments-and-media.md) |
| 権限 | `lib/permissions/can.ts`（およびテスト）、[`docs/permission-tree.md`](../../permission-tree.md)、[03](03-authorization.md) |
| データベーススキーマ | `db/schema/*`、`db/migrations/*` の新しいマイグレーション、[04](04-data-model.md) |
| 認証とセッション | `lib/auth/*`、`app/api/auth/*`、[02](02-identity.md) |
| AI 機能 | `lib/ai/*`、`app/actions/ai.ts`、`app/api/projects/chat/route.ts`、[11](11-ai-and-chat.md) |
| 連携／ジョブ | `lib/integrations/*`、`lib/webhooks/*`、`lib/automations/*`、`worker.js`、[10](10-notifications-and-jobs.md)、[12](12-integrations-and-automations.md) |
| UI のスタイル | `components/ui/*`、`.claude/skills/design-system/SKILL.md`、[09](09-search-navigation-ui.md) |
| デプロイ | [`docs/docker.md`](../docker.md)、[`docs/runbook.md`](../runbook.md)、[`docs/env.md`](../../env.md) |
