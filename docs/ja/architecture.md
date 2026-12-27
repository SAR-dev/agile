---
source: architecture.md
source_hash: 018cffde23d11b7cd9d39a9c0a89220e164d77327c1d7f1c18d199fcc512ee15
---

# アーキテクチャ

Agile は Next.js + TypeScript で構築されたアプリケーションで、PostgreSQL 16 と S3 互換のオブジェクトストレージをデータ層として利用します。キューに積まれたジョブはバックグラウンドのワーカーが処理します。運用者はスタックの前面に HTTPS プロキシを配置します。

```text
Browser ──HTTPS/proxy──> Next.js app (pages, server actions, API routes)
                          ├── PostgreSQL (data, sessions, search, job queue)
                          ├── RustFS (private attachment storage)
                          └── Worker (pg-boss: email, cleanup, video)
```

Docker 構成では、公開ポートはループバックアドレスにバインドされます。プロキシが TLS を終端し、アプリのホストを `127.0.0.1:4000`、`files.` を `127.0.0.1:9000` の RustFS、`diagrams.` を `127.0.0.1:8081` の draw.io へ転送します。

Compose ファイルは [Docker](docker.md)、運用手順は [ランブック](runbook.md) を参照してください。

## リポジトリの構成

| パス | 内容 |
| --- | --- |
| `app/login`、`app/invite/[token]`、`app/auth/magic/[token]` | サインインと招待のフロー |
| `app/w/[ws]/...` | ワークスペースの画面: チケット、ボード、バックログ、Wiki、レポート、会議、チャット、設定 |
| `app/account/...`、`app/admin/...` | アカウント設定とシステム管理画面 |
| `app/actions/*`、`app/api/*` | Server Actions と Route Handlers |
| `components/*`、`lib/*` | UI コンポーネントとドメインロジック |
| `db/schema/*`、`db/migrations/*` | Drizzle のスキーマと SQL マイグレーション |
| `worker.js`、`migrate.js`、`cli.js` | ワーカーのエントリ、マイグレーション実行ツール、ブートストラップ CLI |
| `tests/`、`e2e/` | Vitest と Playwright のテストスイート |
| `docs/` | ドキュメント |

## リクエストのライフサイクル

1. **ロケール:** `getLocale()` が、ユーザー設定、Cookie、`Accept-Language`、英語の順にロケールを解決します。
2. **セッション:** `lib/auth/session.ts` が `__Host-session` を読み取り、ハッシュ化してユーザーを読み込みます。`mfa_pending` のセッションは 2FA のフローに限定されます。
3. **コンテキスト:** `getCtx()`（`lib/permissions/ctx.ts`）が、ユーザーの所属とシステム上の役割を組み立てます。
4. **認可:** `can()` / `assertCan()`（`lib/permissions/can.ts`）が唯一のゲートです。ワークスペース、プロジェクト、Wiki へのアクセスは所属に基づきます。システム管理者はワークスペースの所属を持たず、`/admin` のみを管理します。存在しないリソースは、存在を漏らさずに 404 を返します。
5. **データアクセス:** サービスはすべてのテナント対象クエリをワークスペースで絞り込み、権限を確認します。通常の読み取りでは論理削除済みの行を除外します。
6. **バリデーション:** Zod スキーマが、アクション、ルート、サービスの各境界で入力を検証します。
7. **変更処理:** 複数行にまたがる書き込みはトランザクション内で実行します。アクティビティや通知といった副作用はその後に書き込み、必要に応じてページを再検証します。
8. **保護:** 状態を変更するルートはオリジンを確認し、認証に関する機微なエンドポイントにはレート制限を設けます。AI および保存済みチャットのアクションはユーザー単位でレート制限されます。サーバーログは固定の許可リストに沿ったプロパティのみを出力します（`lib/log-safe.ts`）。

## 認証と権限

アカウントは招待または `cli.js` によってのみ作成されます。サインインには、ハッシュ化された使い捨ての期限付きメールコードまたはマジックリンクを使います。任意機能として、リカバリーコード付きの TOTP 2FA を利用できます。

| 範囲 | アクセス |
| --- | --- |
| ワークスペース | `owner` / `member` の所属 |
| プロジェクト | `restricted` が無効ならワークスペースのメンバーに公開。有効なら指定ユーザーに `lead` / `member` / `viewer` を付与 |
| Wiki スペース | スペースの既定値と個別付与を組み合わせた `none` / `view` / `edit` / `admin` |
| システム管理者 | `/admin` のみ。ワークスペースの所属は持たない |
| 添付ファイル | アップロードとダウンロードの前に親オブジェクトに対して権限を確認 |

判定ツリーの詳細は [権限ツリー](permission-tree.md) を参照してください。

## データモデル

PostgreSQL 16 を使い、`citext`、`pg_trgm`、生成列 `tsvector` を利用します。スキーマファイルは `db/schema/*`、マイグレーションは `db/migrations/*` に置かれます。

- **識別情報:** users、sessions、login codes、invites、recovery codes、rate limits、OIDC links
- **ワークスペース:** workspaces、memberships、projects、statuses、ticket types、labels、custom fields、API tokens、integrations。`projects.chat_name` はプロジェクトの AI アシスタントの任意の名前です（1〜30文字。null の場合は「AI チャット」）
- **チケット:** tickets、sprints、sprint history、comments、attachments、links、watchers、saved filters、worklogs
- **Wiki:** spaces、pages、versions、drafts、comments、reactions、permissions、backlinks、templates
- **会議:** meetings、attendees、action items
- **コラボレーション:** mentions、notifications、notification preferences
- **個人用:** to-dos、day plan、team view、プライベートメモ
- **管理:** audit records、instance settings、announcements、pg-boss のテーブル

データベースの規約は次のとおりです。

- 主キーは UUID、メールアドレスは `citext` を使います。
- 順序付けには `rank text COLLATE "C"` と `rankBetween()`（`lib/rank.ts`）による小数ランクを使います。
- チケット、コメント、ページ、ページコメント、添付ファイルは `deleted_at` で論理削除します。
- 作成者・操作者への参照は `ON DELETE RESTRICT` です。更新可能なテーブルには `set_updated_at()` トリガーを設定します。
- データベース側で強制するルールには、プロジェクトごとのアクティブスプリントは 1 つまで、親チケットのタイプ検査、返信の深さ制限、同一スペース内の親ページ、添付ファイルの単一親チェックなどがあります。

## 主要なフロー

### コメントスレッド

チケットと Wiki ページのルートコメントは、`resolved_at` によって閉じたり、返信によって再開したりできます。既定の一覧では未解決のスレッドと `closedCount` を返し、閉じたスレッドは別のページング付き読み取りで必要に応じて取得します。

オブジェクトごとに 1 件のルートコメントを要約として固定できます。固定時は親行をロックして同時固定による衝突を防ぎ、固定済みコメントを閉じたり削除したりすると固定が解除されます。チケットのクローズ、再オープン、固定、固定解除のイベントは、ホームおよびプロジェクトのアクティビティフィードから除外されます。

### 添付ファイル

アップロードは 2 段階です。まず署名付き URL を発行してオブジェクトストレージへ直接アップロードし、その後に確認（サイズ、MIME タイプ、ウイルス検査、ready 状態への変更）を行います。ダウンロード時は権限を確認し、有効期限の短い署名付き URL を返します。

### スプリントとボード／バックログ

スプリントの作成、開始、完了、繰り越しに対応しています。完了時には履歴を保存し、未完了の作業を指定した対象へ移します。ボードとバックログでの移動には小数ランクを使います。

### Wiki

スペース内にネストしたページを置き、下書き、公開、バージョン履歴、復元をサポートします。公開時には、可能であれば競合した編集をマージします。ページ単位の権限はスペースのアクセス権に追加されます。

### 検索とナビゲーション

Postgres の全文検索（`simple` 設定）に加え、日本語テキスト向けに trigram を使った `ILIKE` のフォールバックを備えます。`ENG-42` のようなチケットキーは、プロジェクトキーと番号から直接検索します。`⌘K` でコマンドパレットを開きます。

### モバイル向けルート制限

Agile はスマートフォンでも画面が崩れないように作られていますが、モバイル専用製品ではありません。`lib/nav/mobile-policy.ts` がデスクトップ専用画面の一覧（管理、ショーケース、メモ、印刷、ドラッグ操作のボード／バックログ／ロードマップ／カレンダー、スプリント、レポート、設定、リッチエディター、Wiki 管理）を 1 か所で定義します。適用箇所は `proxy.ts` のみです。`MobileViewportSync` が `matchMedia` で同期する `mobile` Cookie、または `Sec-CH-Viewport-Width` クライアントヒントが 768px 未満を示すと、該当ルートは共通の `/desktop-only` 案内へ書き換えられます。元の URL は保持され、リンクコピーとモバイル向けページへの導線を表示します。認証・公開・日常の閲覧／入力画面はそのまま利用できます。

### プライベートメモ

`/notes` はワークスペースの外にある、ユーザーごとに 1 つのノートブックです。`notes` は `user_id` のみをスコープとし、ドラッグによる並び替えのための分数ランキングキー `rank text COLLATE "C"`（`rankBetween`）と、一覧の抜粋用のプレーンテキスト twin `body_text` を持ちます。エディターは `notes` ケイパビリティプリセットを使い、テキストと書式のみを許可します。メディア、埋め込み、共有参照はツールバーと `checkContentJson` の両方で拒否されます。並び順の変更はユーザーごとのアドバイザリロックを取ります。`updated_at` はタイトルか本文が変わったときだけ更新され（保存時の版チェックに使うため）、未保存の下書きは元にした版の情報とともにブラウザーに保持されます（`lib/notes/draft.ts`）。

### 通知とジョブ

通知は Postgres に保存し、ベストエフォートで SSE により配信します。メールやダイジェストのジョブを起動することもできます。`worker.js` が pg-boss のジョブを処理します。サーバーレス環境では、代わりに `/api/jobs/*` のスイープ処理を使います。

### AI とチャット

ワークスペースごとに OpenAI 互換のプロバイダーを 1 つ設定できます。API キーは AES-256-GCM で暗号化して保存します。AI による下書きは、挿入前にプレビューできます。

ワークスペースのチャットは `/w/[ws]/chat` にあり、履歴の横に全画面ビュー、プロジェクト画面にはスライドオーバーのパネルを表示します。チャットはプロジェクト、チケット、Wiki ページ、またはプロジェクトなしに紐づけられます。プロジェクトリードまたはワークスペースオーナーはプロジェクトのアシスタントに名前を付けられ（`projects.chat_name`）、チャット画面・Markdown エクスポート・システムプロンプトで使われます。

質問ごとのコンテキストは、チャットの対象（チケットの詳細・コメント・関連チケット・言及しているページ、または Wiki ページの本文・コメント・リンク先ページ）と明示的な `@` 参照から組み立て、それぞれ閲覧者のアクセス権で絞り込みます。

質問と回答は作成者に限られ、プレーンテキストで保存され、最終メッセージから 90 日間保持されます。作成者ごとに最大 10 件まで固定したチャットは、年数と件数の制限の対象外です。チャットのファイルは非公開で、オブジェクトストレージに保存されます。

## 外部 Git イベントの受信

`app/api/integrations/[provider]` が署名を検証し、ペイロードを正規化（`lib/integrations/normalize.ts`）して冪等に保存（`lib/integrations/process.ts`）したうえで、自動化を実行します。`pr.merged` をトリガーするのは、マージを行った配信のみです。

CI 結果はコミット SHA でリンクと照合し、チェックごとに記録します。リンクを解除すると `ticket_dev_links.removed_at` が設定され、後続のイベントではリンクを復元せず自動化も実行しません。`integration_deliveries` には、エンドポイントごとに検証済みの直近 20 件の配信を保持します。

## インストール可能なアプリ（PWA）

マニフェスト、アイコン、最小限の Service Worker を同梱しています。ワークスペースのデータはオンライン専用で、キャッシュされるのはコンテンツハッシュ付きのビルドアセットと静的なオフラインページのみです。リリースバージョンは `scripts/release.sh` によって `public/sw.js` に刻み込まれます。

## どこから手を付けるか

| 変更内容 | 開始場所 |
| --- | --- |
| 新しいページやルート | `app/w/[ws]/...` とシェルのナビゲーション関連ファイル |
| チケットの挙動 | `lib/tickets/*`、`components/tickets/*` |
| 権限 | `lib/permissions/can.ts`（およびテスト） |
| データベーススキーマ | `db/schema/*`、マイグレーション |
| 認証とセッション | `lib/auth/*`、`app/api/auth/*` |
| 管理機能 | `app/admin/*`、`lib/admin/*` |
| UI のスタイル | `components/ui/*` と `.claude/skills/design-system/SKILL.md` |
| AI 機能 | `lib/ai/*`、`app/actions/ai.ts`、`components/projects/*` |
| デプロイ | [Docker](docker.md)、[ランブック](runbook.md) |

## 対象外とするもの

公開サインアップ、オフライン編集、リアルタイム共同編集、ネイティブモバイルアプリは、意図的にスコープ外としています。
