---
source: architecture/01-overview.md
source_hash: 57c1bc4bc4954937b1d2f14712d301a5c440fd00fe7fc97fc787d0494c5cf02f
---

# 01 — システム概要

Agile は、課題追跡と Wiki を組み合わせたセルフホスト型の招待制ワークスペースです。**Next.js 16 + React 19 + TypeScript** で構築され、**PostgreSQL 16**、**S3 互換のオブジェクトストレージ（RustFS）**、**独立した pg-boss ワーカー**をバックエンドに持っています。Server Components が読み取り、Server Actions が書き込みを行い、Route Handlers がプロトコルレベルの処理（認証、ファイル、連携、cron、REST API）を担い、ワーカーが非同期ジョブを実行します。

基本方針は**すべての操作に対して信頼できる単一のサーバー経路を通すこと**です。ブラウザはアプリケーションの認証情報を使って Postgres や S3 と直接通信せず、いかなる変更処理もセッション解決と `assertCan()` をバイパスしません。

```mermaid
flowchart TB
    Browser["ブラウザ / PWA<br/>（Server Components、Server Actions、SSE）"]
    Proxy["運用者の HTTPS プロキシ<br/>TLS 終端（Compose には含まれません）"]

    subgraph Compose["Docker Compose スタック（ポートは 127.0.0.1 にバインド）"]
        App["app :4000<br/>Next.js standalone（node server.js）"]
        Worker["worker<br/>node worker.js（pg-boss）"]
        PG["postgres :16<br/>データ · セッション · tsvector · pg-boss キュー"]
        S3["rustfs :9000<br/>非公開 S3 添付ファイル"]
        Clam["clamav<br/>アップロード時のウイルススキャン"]
        Diagrams["diagrams :8081<br/>セルフホスト draw.io（任意のプロファイル）"]
        Mail["mailpit :11025 / :11125<br/>ローカルメール捕捉（dev プロファイル）"]
    end

    Browser -- "HTTPS" --> Proxy
    Proxy -- "app ホスト" --> App
    Proxy -- "files.&lt;DOMAIN&gt;<br/>パスと Host は変更せず<br/>（S3 署名）" --> S3
    Proxy -- "diagrams.&lt;DOMAIN&gt;" --> Diagrams

    App <-->|"Drizzle / pg"| PG
    Worker <-->|"pg-boss + クエリ"| PG
    App -- "presigned PUT / 署名付き GET URL" --> S3
    Worker -- "孤立ファイルの削除 / 動画" --> S3
    App -- "POST scan" --> Clam
    App -- "SMTP" --> Mail
    Worker -- "SMTP" --> Mail
```

## 配備構成

Compose スタックにはリバースプロキシは同梱されません。公開ポートはループバックアドレスにのみバインドされ（`app` は `127.0.0.1:4000`、RustFS は `9000`、draw.io は `8081`）、運用者が HTTPS プロキシを前面に配置して次の 3 つのホストを転送します。

| 公開ホスト | 転送先 | 理由 |
| --- | --- | --- |
| `APP_URL` | `127.0.0.1:4000` | アプリケーション本体 |
| `files.<DOMAIN>` | `127.0.0.1:9000` | **パスと `Host` ヘッダーを変更しない**ことで、署名付き S3 URL とその署名を有効に保つため |
| `diagrams.<DOMAIN>` | `127.0.0.1:8081` | 有効にした場合のセルフホスト draw.io エディター |

`TRUST_PROXY=1` は、唯一のイングレスが `X-Forwarded-For` を上書きする場合**にのみ**設定します。永続的な状態は名前付き Docker ボリューム（`pg_data`、`rustfs_data`、`clamav_data`）に格納されます。

3 つの Compose スタックが `scripts/stack.sh <dev|local|prod> <up|logs|ps|down|init>` を通じて 1 台のマシンを共有します:

| スタック | アプリのソース | env ファイル | アプリのポート | ファイルのポート | 用途 |
| --- | --- | --- | --- | --- | --- |
| `dev` | ホスト上での `pnpm dev` | `.env` | `4000` | `9000` | 開発、e2e、テスト |
| `local` | ローカルソースからのビルド | `.env.docker-local` | `4100` | `9100` | ローカルソースから作る本番相当のイメージ |
| `prod` | 公開済み GHCR イメージ | `.env.production` | `4200`（設定可能） | `9200` | セルフホスト運用 |

ベースの Compose ファイルには `build:` セクションがありません。1 つのビルド済みイメージを多数の運用者が共有し、設定は実行時の環境変数から与えます。[Docker](../docker.md)、[ランブック](../runbook.md)、[環境変数](../../env.md) を参照してください。

## 8 ステップのリクエストライフサイクル

ページ読み込み、Server Action、Route Handler、`/api/v1` 呼び出しなど、すべてのリクエストは同じパイプラインを通ります。

```mermaid
sequenceDiagram
    autonumber
    actor U as ブラウザ
    participant M as proxy.ts<br/>（Next ミドルウェア）
    participant I as i18n/request.ts
    participant S as lib/auth/session.ts
    participant C as lib/permissions/ctx.ts<br/>getCtx()
    participant A as lib/permissions/can.ts<br/>assertCan()
    participant D as lib/** サービス<br/>＋ db/schema/*
    participant L as lib/log-safe.ts

    U->>M: HTTP リクエスト（Cookie または Bearer トークン）
    M-->>U: セキュリティヘッダー（CSP、HSTS、nosniff、no-referrer）
    Note over M: __Host-session のない保護対象パス<br/>→ 302 /login?next=…
    M->>I: 続行
    I->>I: ロケール = ユーザー設定 → NEXT_LOCALE<br/>→ Accept-Language → en
    I->>S: セッションを解決
    S->>S: __Host-session をハッシュ化して sessions + users を読み込み<br/>deactivated_at と mfa_pending を確認
    S->>C: userId（または API トークンの tokenClaims）
    C->>C: Ctx: memberships, projectRoles,<br/>restrictedProjects, systemRole, api scopes
    C->>A: アクションとリソースを認可
    alt 拒否（見えないリソース）
        A-->>U: 404 Not found（またはリダイレクト）
    else 拒否（見えるが権限不足）
        A-->>U: 403 Forbidden / ActionResult のエラー
    else 許可
        A->>D: Zod で検証したサービス呼び出し<br/>（複数行の書き込みはトランザクション）
        D->>D: アクティビティ行、通知、revalidatePath
        D-->>U: RSC ペイロード / ActionResult / HTTP レスポンス
    end
    Note over D,L: 予期しない失敗は許可リスト経由でログに記録<br/>クエリ値・プロンプト・シークレットは絶対に記録しません
```

1. **ミドルウェア（`proxy.ts`）**は、設定済みの `files.<DOMAIN>` および `diagrams.<DOMAIN>` オリジンを許可する静的な CSP、HSTS、`nosniff`、`Referrer-Policy: no-referrer`、`frame-ancestors 'none'` を設定します。`__Host-session` Cookie を持たない保護対象パス（`/w`、`/admin`、`/account`、`/feedback`）は `/login?next=…` へリダイレクトされます。
2. **ロケール（`i18n/request.ts`）**は、ユーザーの保存済み言語、`NEXT_LOCALE` Cookie、`Accept-Language`、英語の順に解決します。URL に**ロケールのプレフィックスは付かず**、ユーザーが作成したコンテンツは翻訳されません。
3. **セッション（`lib/auth/session.ts`）**は `__Host-session`（`HttpOnly; Secure; SameSite=Lax`）を読み取り、検索前にハッシュ化してユーザーを読み込み、`deactivated_at` と `mfa_pending` を確認します。2FA 保留中のセッションは、*2FA 関連のエンドポイントのみ*へ通過できます（[02 — 認証](02-identity.md) を参照）。
4. **コンテキスト（`lib/permissions/ctx.ts`、`getCtx()`）**は、アーカイブされていないワークスペースでの有効な所属、プロジェクトの役割、制限対象プロジェクトの集合、システム上の役割、任意の API トークンスコープを含む `Ctx` を組み立てます。Bearer トークンは、1 つのワークスペースと `read`／`write` スコープに限定されたコンテキストを生成します。
5. **認可（`lib/permissions/can.ts`、`assertCan()`）**が唯一のゲートです。テナント対象クエリは、クライアント入力ではなく**リソース側**からワークスペースへ結合します（[03 — 認可](03-authorization.md) を参照）。
6. **バリデーション**はすべての境界で行われます。アクション、Route Handler、サービスでは Zod を使用し、TipTap JSON には構造的な検証（`lib/editor/validate-content.ts`）とプレーンテキストの双子カラムを適用します。
7. **変更処理**では、複数行にまたがる操作をトランザクション内で実行し、本体の書き込みの後にアクティビティと通知の副作用を書き込み、影響するページを再検証します。
8. **ログ出力（`lib/log-safe.ts`）**はログフィールドを許可リストで制限し、チケット本文、AI プロンプト、コード、シークレットがサーバーログに入らないようにします。ワーカーの Pino ロガーも同様に `email`、`to`、`token`、`code`、`password`、`secret` をマスクします。

### 読み取り／書き込みの契約

```mermaid
flowchart LR
    subgraph Read["読み取り経路"]
        RSC["Server Component<br/>app/w/[ws]/.../page.tsx"] --> Loader["lib/**/view-data.ts<br/>またはクエリヘルパー"]
        Loader --> Scope["ワークスペースでスコープされた SQL<br/>Drizzle 経由"]
        Scope --> PG1[("PostgreSQL")]
    end
    subgraph Write["書き込み経路"]
        Form["クライアントのフォーム / ボード / エディター"] --> Action["defineAction()<br/>app/actions/_define.ts"]
        Action --> Z["Zod schema.parse(input)"]
        Z --> RC["requireCtx()"]
        RC --> AZ["authorize(ctx, data)<br/>= assertCan()"]
        AZ --> Run["run(ctx, data)<br/>サービス側トランザクション"]
        Run --> PG2[("PostgreSQL")]
        Run --> FX["アクティビティ · 通知<br/>revalidatePath()"]
    end
```

`defineAction`（`app/actions/_define.ts`）は `authorize` を**必須引数**にするため、権限チェックを忘れるとレビューコメントではなく TypeScript のコンパイルエラーになります。予期しないエラーはすべて、アクション名とユーザー・ワークスペースのコンテキストを含む `ActionResult` に変換されます。

## レイヤー構成図

| レイヤー | パス | 責務 |
| --- | --- | --- |
| ルーティングとページ | `app/w/[ws]/...`, `app/account`, `app/admin`, `app/notes`, `app/feedback`, `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | App Router の画面、レイアウト、`loading.tsx` スケルトン |
| 変更処理 | `app/actions/*`（28 ファイル、例: `tickets.ts`、`wiki-pages.ts`、`sprints.ts`、`ai.ts`） | `defineAction` ラッパー: 検証 → 認可 → サービスの呼び出し |
| プロトコルハンドラー | `app/api/*` | 認証、添付ファイル、アイコン、通知／SSE、連携、ジョブ、`/api/v1`、`/api/mock`、`/api/health` |
| シェルと UI | `components/shell/*`, `components/ui/*`, `components/wiki/editor/*`, `components/tickets/*` | 固定のレール／サイドバー／トップバー、プリミティブ、共通エディター |
| ドメインサービス | `lib/*`（`auth`, `permissions`, `tickets`, `wiki`, `sprints`, `ai`, `search`, `notifications`, `attachments`, `integrations`, `automations`, `feedback`, `notes`, `jobs`, `env`, `log-safe`） | ビジネスルール、トランザクション、副作用 |
| データ | `db/schema/*.ts`（21 ファイル、91 テーブル）、`db/migrations/*`（58 の SQL マイグレーション） | Drizzle スキーマ、生成列、制約、トリガー、インデックス |
| バックグラウンド | `worker.js`, `lib/jobs/cleanup-sql.mjs` | 13 種類の pg-boss ハンドラー、孤立 S3 ファイルの削除、SMTP |
| ツール | `migrate.js`, `cli.js`, `scripts/stack.sh`, `tests/`, `e2e/`, `scripts/screenshots.ts` | マイグレーション、運用者向けブートストラップ CLI、スタック、検証 |

![ワークスペースのホーム：固定レール、サイドバー、トップバー](../../screenshots/04-workspace-home.png)

## 設定と安全ガードレール

- **`lib/env.ts`** が実行時設定を Zod で一度だけ解析します。本番環境では、`AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY`、`JOB_SECRET`、または公開済み RustFS 認証情報に開発用の既定値が残っていると起動を拒否します。スクリプト、マイグレーション、ワーカー、テストツールは運用変数を `process.env` から直接読み取ります。
- **実行時のブランディング**（`APP_NAME`、`APP_TAGLINE`、`APP_LOGO_URL`、`APP_PRIMARY_COLOR`）はサーバー側で検証されます（厳格なオリジンと `#rrggbb`）ので、1 つのイメージを複数の運用者で共有できます。
- **i18n** は UI 文字列、バリデーションメッセージ、アクションエラー、メール、日付書式に `messages/en.json` と `messages/ja.json` の `next-intl` カタログを使用します。
- **セキュリティヘッダー**はリクエスト時に付与されるため、実行時環境変数が読み込まれる前にビルドされた Docker イメージでも、設定済みの `files.` ホストを認識します。

## 次に読む場所

- `Ctx` を取得する仕組みは [02 — 認証とサインイン](02-identity.md)
- `assertCan()` が許可する操作は [03 — 認可とテナンシー](03-authorization.md)
- データベースの構造は [04 — データモデルとデータベース規則](04-data-model.md)
