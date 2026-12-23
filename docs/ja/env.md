---
source: env.md
source_hash: 32877cd8c13124498cb8c320fe7778bcaacd0d958281140c21fc8f2c1a6a9162
---

# 環境変数

環境変数はコードの外にある設定です: 公開するウェブのアドレス、データベースの場所、サインインを守る秘密の鍵など。配備のときに設定します。開発では安全な既定値があるので、何も設定せずに起動できます。

**必須** や **秘密** と書かれたものは、本番では意図して設定する値と考えてください。他の聞き慣れない言葉は [`glossary.md`](glossary.md) にあります。

アプリは実行時の設定を `lib/env.ts` で一度だけ読み、Zod で検証します。CLI のスクリプト、ワーカー、マイグレーション、e2e のヘルパーは、それぞれの運用の変数を `process.env` から直接読みます。それらは二つ目の表にあります。始めるには、ホストの開発用には `.env` に、Docker Compose には `.env.production` に `.env.example` をコピーします。どちらも git には入れません。

**このガイドの内容:** アプリの変数、スクリプトが読む運用の変数、値の出どころ、ある配備のスナップショット、秘密の安全の規則。

## アプリの変数（`lib/env.ts`）

アプリ自身が起動時に読む変数です。

| 変数 | 既定値 | 本番 | 用途 |
| ---- | ---- | ---- | ---- |
| `NODE_ENV` | `development` | Next/Vitest が設定 | `development`・`test`・`production` を選びます。`test` では `db/index.ts` が `TEST_DATABASE_URL` に接続します。 |
| `DATABASE_URL` | `postgres://postgres:dev@localhost:55432/app` | **必須** | アプリ、`migrate.js`、`worker.js`、`cli.js` が使う Postgres の接続です。アプリにはプールした Neon の URL を使い、LISTEN・pg-boss・マイグレーションは設定されていれば `DATABASE_URL_UNPOOLED` を優先します。 |
| `TEST_DATABASE_URL` | `postgres://postgres:dev@localhost:55432/app_test` | Vercel では不要 | Vitest の統合テスト用の専用データベースです。リセットのヘルパーはこれ以外を切り詰めません。 |
| `DATABASE_URL_UNPOOLED` | 未設定（`DATABASE_URL` と同じ） | プールするホスティングでは必須 | LISTEN・pg-boss・マイグレーションのためのセッションモードの接続です（トランザクション型のプーラーでは扱えません）。Vercel で設定し（Neon の連携が入れる）、Docker では未設定のままにします。 |
| `JOB_DISPATCH` | `boss` | Vercel では `sweep` | `boss`: pg-boss のジョブを `worker.js` 用に積みます（セルフホスト）。動画の圧縮もそこで動くので、ワーカーにはアプリの環境が必要です。`sweep` の配備では動画を圧縮しません。`sweep`: メールと Webhook の行を保留のままにし、`/api/jobs/*` の cron のエンドポイントが処理します（サーバーレス）。 |
| `ALLOW_MOCK_API` | `0` | `0`（オフ） | 本番で読み取り専用のモックのフィクスチャ API（`/api/mock/*`）を提供します。デモやスクリーンショットのジョブだけのもので、本物の配備では決して有効にしないでください。 |
| `DEMO_MODE` | `0` | `0`（オフ） | 社内デモ用のモードです。ログインページがデモの役割を並べ（ログインとコードのページに黄色い「デモモード」の帯）、`POST /api/auth/login-code` が `admin@`・`owner@`・`member@example.test` の 6 桁のコードを、サインインのレート制限を飛ばして返します。ログインのエンドポイントに届く人は誰でもこれらのアカウントでサインインできるので、本物や公開の配備では決して有効にしないでください。 |
| `JOB_SECRET` | 未設定（開発用の代替） | **必須の秘密** | 独立したワーカーが `/api/jobs/*` に送るベアラートークンです。ジョブの認可専用で、`AUTH_SECRET` と使い回さないでください。本番ではこれがないとワーカーは起動を拒みます。 |
| `CRON_SECRET` | 未設定 | Vercel では **秘密** | Vercel Cron が `/api/jobs/*` に送るベアラートークンです。`JOB_SECRET` が未設定のときの代替として受け付けます。`AUTH_SECRET` はここでは受け付けません。 |
| `AUTH_SECRET` | `dev-only-auth-secret-change-me` | **必須の秘密** | ログインコードとリカバリーのハッシュの HMAC の鍵です。変えると未使用のコードは無効になります。本番では開発用の既定値のままではアプリは起動を拒みます。 |
| `TOTP_ENC_KEY` | `dev-only-totp-encryption-key-change-me-000000` | **必須の秘密** | 保存する TOTP の秘密と Webhook の署名の秘密の AES-256-GCM の鍵です。変えるには再暗号化が必要です。本番では開発用の既定値のままでは起動を拒みます。 |
| `AI_ENC_KEY` | `dev-only-ai-encryption-key-change-me-000000` | **必須の秘密** | ワークスペースの AI の API キーの AES-256-GCM の鍵です。変えると保存したキーは読めなくなり、オーナーが入れ直します。本番では開発用の既定値のままでは起動を拒みます。 |
| `AI_ALLOW_PRIVATE_NETWORK` | `0` | Ollama をセルフホストするとき以外は `0` | ループバックやプライベートなネットワークの AI サーバーを許可します。メタデータやリンクローカルのアドレスはブロックされたままです。 |
| `LINK_EMBED_ALLOW_PRIVATE_NETWORK` | `0` | `0` | Wiki のリンク埋め込み（Open Graph）の取得で、プライベートやループバックのアドレスを許可します。サインインした誰でも URL を貼れるので AI の切り替えとは別です。メタデータとリンクローカルはどちらでもブロックされます。 |
| `APP_URL` | `http://localhost:4000` | **必須** | マジックリンクや招待のリンク、認証の `Origin` の確認に使う公開のオリジンです。配備のホストとプロトコルに一致させてください。 |
| `OIDC_ISSUER_URL` | 未設定 | 任意 | SSO の提供元の issuer URL です（ロードマップのフェーズ 12）。`OIDC_*` の三つすべてが設定されたときだけ SSO が有効になります。 |
| `OIDC_CLIENT_ID` | 未設定 | 任意 | このアプリ用に提供元に登録した OAuth のクライアント id です。 |
| `OIDC_CLIENT_SECRET` | 未設定 | **秘密** | OAuth のクライアントの秘密です。登録するリダイレクト URI は `<APP_URL>/api/auth/oidc/callback` です。 |
| `DIAGRAMS_URL` | 未設定 | 任意 | draw.io の埋め込みエディタのベース URL です（例: `https://embed.diagrams.net` やセルフホストのサイドカー）。未設定なら図の編集と挿入は完全に無効です。HTTPS が必要です（ローカルのサイドカーに限り `NODE_ENV=development` では HTTP も可）。設定するとアプリの CSP がこのオリジンの枠だけを許し（`frame-src`）、エディタのオーバーレイはすべての postMessage をこのオリジンに対して検証します。ブラウザは実行時に `/api/diagrams/config` から値を読みます。セルフホストでは `docker compose --profile diagrams up -d diagrams` で起動し、サブドメイン（例: `diagrams.<domain>`）を Caddy でサイドカーへ向け、`DIAGRAMS_URL=https://diagrams.<domain>` を設定します。 |
| `TRUST_PROXY` | `0` | Compose か Vercel では `1` | レート制限のため `X-Forwarded-For` を信頼します。唯一の入口（Caddy か Vercel のエッジ）がヘッダーを上書きするときだけです。そうでないと、プロキシされないすべてのリクエストがひとつの枠を共有します。 |
| `VIRUS_SCAN_ENABLED` | `1` | 管理者の設定に関係なく検査を完全に切るときだけ `0` | |
| `VIRUS_SCAN_HOST` / `VIRUS_SCAN_PORT` | `clamav` / `3310` | アップロードの検査の ClamAV の接続先（既定は Compose のサービス名）。 | |
| `SMTP_HOST` | `localhost` | 提供元による | サインイン・招待・通知のメールの SMTP サーバー。ローカルの Mailpit は `localhost`、Compose は `mailpit`。 |
| `SMTP_PORT` | `11025` | 提供元による | ローカルの Mailpit の SMTP のポートは `11025`、Compose の中は `1025`。 |
| `SMTP_USER` / `SMTP_PASS` | 空 | 提供元による | SMTP の認証情報。Mailpit なら空で構いません。 |
| `SMTP_FROM` | `Agile <no-reply@example.test>` | **推奨** | 送信元のアドレスです。本番では検証済みのドメインを使ってください。 |
| `APP_NAME` | 翻訳された名前 | 任意 | 表示名で 1〜40 文字です。 |
| `APP_TAGLINE` | 同梱の文字列 | 任意 | タブのタイトルとマニフェストの説明で、120 文字までです。 |
| `APP_LOGO_URL` | `/logo.svg` | 任意 | 同じオリジンのパス（Docker では `./branding/` のファイル、例: `/branding/logo.svg`）か、`APP_URL` / ファイルのオリジン上の URL です。それ以外は無視されます。 |
| `APP_PRIMARY_COLOR` | `#0f766e` | 任意 | `#rrggbb` のみです。ボタンの白い文字が読める濃さの色を選んでください。[ブランディング](docker.md#branding-make-it-your-own)を参照。 |
| `RUSTFS_ENDPOINT` | `http://localhost:9000` | 添付ファイル | サーバー側の RustFS の接続先。Compose は `http://rustfs:9000`。 |
| `RUSTFS_PUBLIC_ENDPOINT` | `RUSTFS_ENDPOINT` の値 | アップロード | 署名付き URL だけに使うホストです。本番は `https://files.<DOMAIN>` で、S3 の署名がパスを含むので Caddy はパスを変えずに転送します。 |
| `RUSTFS_BUCKET` | `attachments`（`NODE_ENV=test` では `attachments-test`） | 添付ファイル | バケット名。 |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | `dev` / `dev-secret-change-me` | 添付ファイルの秘密 | RustFS の認証情報です。本番では変えてください。 |

## 運用の変数（スクリプトが読む）

アプリの実行時の設定ではありません。スクリプト、テスト、ビルドの道具が実行時に直接読みます。

| 変数 | 使うもの | 用途 |
| ---- | ---- | ---- |
| `MAILPIT_URL` | `e2e/login.spec.ts` | ログインのスペック用の Mailpit の HTTP API。既定は `http://127.0.0.1:11125`。 |
| `E2E_BASE_URL` | `playwright.config.ts` | Playwright のアプリのオリジンを上書きします。既定は `http://localhost:4000`。 |
| `E2E_LOAD` | `e2e/load.spec.ts` | `1` で K9 の 50 ユーザーの試験を走らせます（CI は本番ビルドに対して行います）。 |
| `K9_P95_MS` | `e2e/load.spec.ts` | K9 の p95 の目標値。既定は `5000` ms。 |
| `SCREENSHOT_PORT` | `scripts/screenshots.ts` | スクリーンショット用の一時サーバーのポート。既定は `3100`。 |
| `PORT` | Next のサーバー / Compose | アプリが待ち受けるポート。`4000`。 |
| `DOMAIN`、`POSTGRES_DB`、`POSTGRES_USER`、`APP_IMAGE` | `docker/docker-compose.yml`、Caddy | Compose/Caddy の設定で、既定値があります。`APP_IMAGE` はアプリ/ワーカーのイメージを選びます（本番は公開されたタグ、ローカルでビルドするなら `jira-wiki:dev`）。 |
| `BACKUP_DIR` | `scripts/backup.sh`、`scripts/backup-rustfs.sh` | ダンプとバケットのミラーを書き出す場所。 |
| `REGISTRY`、`IMAGE_NAME`、`VERSION` | `scripts/release.sh` | Docker イメージの宛先。既定は `ghcr.io/<小文字の GITHUB_REPOSITORY>` と git のタグ/sha。 |
| `APP_VERSION`（Docker のビルド引数） | `docker/Dockerfile` | `scripts/release.sh` が `VERSION` から設定し、`scripts/stamp-sw.mjs`（`prebuild` の段）が PWA のサービスワーカーに刻みます。Vercel では代わりに `VERCEL_GIT_COMMIT_SHA` を使います。未設定なら `dev`。 |
| `EMAIL_TEST_TO` | `pnpm email:test` | 手動のメールのスモークテストの宛先。 |

`.env.example` は意図して秘密を含めず、上のアプリの変数の場所だけを書いています。国際化で環境変数は増えません。

## 値の出どころ

- **ローカルのホストでの開発:** `.env` か `.env.local`（git に入れません）。`lib/env.ts` の既定値はローカルの Compose のポートを指します。
- **Docker Compose:** `.env.production` と `secrets/pg_password`。`scripts/dev-up.sh` が開発専用の値を生成し、`docker/dev-host-ports.yml` を適用します。
- **Vercel:** プロジェクトの環境変数です。`vercel env add <NAME> production,preview,development` で設定し、`vercel env pull .env.local` で手元に同期します。配備は `pnpm vercel-build`（`node migrate.js && next build`）を実行するので、未適用のマイグレーションは自動で適用されます。失敗したマイグレーションは黙ってずれずに配備を失敗させます。手順の詳細は [`vercel.md`](vercel.md) にあります。

Neon のマーケットプレイスの連携は `POSTGRES_URL`、`PGHOST`、`NEON_*`、`AWS_*` の変数も入れます。アプリは今は、あれば `DATABASE_URL_UNPOOLED` を読み、`RUSTFS_*` のストレージの設定には `AWS_ENDPOINT_URL_S3` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` に代替します。残りの入れられた名前は無視されます。

## 現在の配備の状態

> **スナップショットで、生きた確認ではありません。** 最後に見直したときのある配備の設定で、古くなっているかもしれません。`runbook.md` は標準のセルフホスト（Docker + Caddy）の構成を説明し、下の Vercel/Neon のメモとは違います。どの行も信じる前に自分の環境を確かめてください。

- `DATABASE_URL` は Neon の `neondb`（us-east-1）を指し、`vercel-build` が配備のたびにマイグレーションを適用します。
- `AUTH_SECRET`、`TOTP_ENC_KEY`、`APP_URL` は Vercel の変数として設定されています。
- `SMTP_*` の変数はプロジェクトの環境にありますが、届くかは未確認です: 送信は `lib/email.ts` の最善努力の `deliver()` を使い、失敗はコードやトークンなしで記録され、リクエストを失敗させません。[`vercel.md`](vercel.md) の Gmail のメモとトラブルシューティングを見てください。
- システム管理者は任意で先に `cli.js setup-admin-2fa` を済ませてからサインインできます（後からアカウント → セキュリティで登録してもよい）。登録はサインインに必須ではありません。

## 安全の規則

- 本物の秘密、本物のメールアドレス、本番の URL をフィクスチャやテストにコミットしないでください。`*.example.test` を使ってください。
- 秘密は `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` で作ってください。
- `.env*`、`.vercel/`、`secrets/` は無視されるままにし、コミットするのは `.env.example` だけです。
- `AUTH_SECRET`、`TOTP_ENC_KEY`、`JOB_SECRET`、`SMTP_PASS`、`RUSTFS_SECRET_KEY` は、変える前に人の確認が要る秘密として扱ってください。
