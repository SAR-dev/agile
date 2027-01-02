---
source: docker.md
source_hash: d4490f7b49156a591d9701791a30dc14f6dff965123e90f79374e4cdbc2a4344
---

# Docker で Agile を動かす

このガイドは、Docker Compose で Agile を動かすまでの手順を、順を追って案内します。

初めてのセットアップなら、ここに来たのは正解です。

- **ローカルで Agile を試したり開発したりするなら?** [パート A — ローカルの開発スタック](#パート-a--ローカルの開発スタック)から始めてください
- **ドメインのある本番サーバーに配備するなら?** [パート B — サーバーへの配備](#パート-b--サーバーへの配備)から始めてください
- **すでに動いているなら?** [最初の起動のあと](#最初の起動のあと)と[デイ 2 の運用](#デイ-2-の運用)を見てください

起動後のリリース、バックアップ、ロールバックの詳細は[ランブック](runbook.md)を参照してください。HTTPS を Cloudflare Tunnel 経由で設定する場合は、[`cloudflare.md`](cloudflare.md)を参照してください。環境変数の完全なリファレンスは、リポジトリ内の `docs/env.md` にあります。

## 始める前に: 二つの構成（混ぜないでください）

| 構成 | 使う場面 | ここから |
| --- | --- | --- |
| **A. ローカルの開発スタック** | アプリを試す、ローカル開発、e2e テスト | パート A |
| **B. サーバーへの配備** | 独自のプロキシ経由で HTTPS を使う本番配備 | パート B |

## スタック（Docker が動かすもの）

`docker/docker-compose.yml`（既定のプロジェクト名 `jira-wiki`）は次のサービスを定義します:

| サービス | イメージ | 役割 | ホストのポート（基本の既定値） |
| --- | --- | --- | --- |
| `app` | `docker/Dockerfile` からビルド | Next.js サーバー（`node server.js`） | `127.0.0.1:4000`（`APP_PORT` で変更可能） |
| `worker` | `app` と同じイメージ | バックグラウンドジョブ（`node worker.js`）: メール、ダイジェスト、スイープ | — |
| `postgres` | `postgres:16` | データベース | 内部のみ |
| `rustfs` | `rustfs/rustfs:1.0.7` | S3 互換の添付ファイルストレージ | `127.0.0.1:9000`（`RUSTFS_PORT` で変更可能） |
| `diagrams` | バージョン固定の `jgraph/drawio` | セルフホストの draw.io エディター。図の編集に必須 | `127.0.0.1:8081`（プロファイル `diagrams`） |
| `clamav` | バージョン固定の `clamav/clamav` | ウイルススキャナー（既定で有効） | 内部のみ |
| `bugsink` | `bugsink/bugsink:2.7.4` | 任意のエラートラッカー。[ランブック](runbook.md#エラー報告) を参照 | `127.0.0.1:8000`（`BUGSINK_PORT`、`docker-compose.errors.yml`） |
| `mailpit` | `axllent/mailpit` | 送信メールをローカルで受け止める（プロファイル `dev`） | `127.0.0.1:11025`（SMTP）、`127.0.0.1:11125`（Web UI） |

Compose スタックにはリバースプロキシは同梱されません。公開されるポートはすべてループバックにバインドされます。公開サーバーでは、`127.0.0.1:4000`、`127.0.0.1:9000`、`127.0.0.1:8081` の前に HTTPS プロキシを用意します（例: Cloudflare Tunnel（[`cloudflare.md`](cloudflare.md)））。

データは名前付き Docker ボリューム（`pg_data`、`rustfs_data`、`clamav_data`）に保存されるので、`docker compose down` の後も残ります。

### 大半のセットアップの問題を防ぐ三つの規則

1. **コマンドは配備フォルダーで実行する**（`docker/` を含むフォルダー）。
2. **常にスタックに合った `--env-file` を付ける**（`.env`、`.env.docker-local`、または `.env.production`）。compose ファイルは env ファイルがなくても許容しているので、ファイルがないと気づかぬうちに悪い既定値（コンテナの中の `localhost` など）にフォールバックします。
3. **マイグレーションはアプリの起動時には自動では走らない**。イメージを変えたら `node migrate.js` を明示的に実行してください（パート B、手順 B5）。

### 1 台で 3 つのスタック

`scripts/stack.sh <dev|local|prod> <up|logs|ps|down|init>` は 3 つのスタックを並べて維持します。それぞれ独自の Compose プロジェクト、ボリューム、ポートを持つため、ブラウザの Cookie が互いに上書きされません:

| | dev | ローカルビルド | 本番 |
| --- | --- | --- | --- |
| 起動 | `scripts/stack.sh dev up`、その後 `pnpm dev` | `scripts/stack.sh local up` | `scripts/stack.sh prod up` |
| アプリ | `http://localhost:4000` | `http://127.0.0.1:4100` | `http://prod.localhost:4200`（またはあなたの `APP_PORT`） |
| env ファイル | `.env` | `.env.docker-local` | `.env.production` |
| ファイルストレージ | `9000` | `9100` | `9200`（またはあなたの `RUSTFS_PORT`） |
| メール UI | `11125` | `11126` | お使いの SMTP プロバイダー |

---

## パート A — ローカルの開発スタック

### 必要なもの

- Docker Engine と Compose v2
- Node 22+、pnpm 10（`corepack enable`）
- 空いているループバックポート: `4000`、`55432`、`9000`/`9001`、`11025`/`11125`

### A1. サービスを起動する

```bash
bash scripts/stack.sh dev up
```

これは、まだ存在しない場合にのみ、次のローカルファイルを作成します:
- `.env`（`.env.example` から生成し、ホストのポートを `55432`、`9000`/`9001`、`11025`/`11125` に設定）
- `secrets/pg_password`（開発専用のパスワード `dev`）

Postgres、RustFS、Mailpit が起動します。アプリはホスト上でホットリロード付きで実行されます。

### A2. マイグレーションを実行し、デモデータをシードする

```bash
pnpm install
node --env-file=.env migrate.js
pnpm seed
```

`pnpm seed` は開発用の基本フィクスチャ（ユーザー、ワークスペース、プロジェクト、チケット、Wiki）を作成します。これには次が含まれます:
- `owner@example.test`（ワークスペースのオーナー）
- `member@example.test`（メンバー）
- `viewer@example.test`（メンバー）
- `admin@example.test`（システム管理者。ワークスペースには所属しない）

その後、開発サーバーを起動します:

```bash
pnpm dev
```

開く:
- アプリ: <http://localhost:4000>（`owner@example.test` でサインイン。6 桁のコードは <http://localhost:11125> の Mailpit に届きます）
- コンポーネントショーケース: <http://localhost:4000/showcase>

**注意:**
- `pnpm seed` は冪等です（再実行しても安全）。
- **`pnpm seed` を本番に対して実行しないでください。**

システム管理者は CLI でも管理できます:

```bash
pnpm cli promote-admin --email <email>
pnpm cli demote-admin --email <email>
```

### A3. 停止、再起動、リセット

```bash
COMPOSE="docker compose -p jira-wiki-dev --env-file .env -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # stop containers (keep data)
$COMPOSE up -d         # start again
$COMPOSE down -v       # WARNING: deletes local DB + attachments volumes
```

---

## パート B — サーバーへの配備

### 必要なもの

- Docker Engine と Compose v2 のある Linux ホスト
- ループバックポートを指す HTTPS プロキシ（例: [Cloudflare Tunnel](cloudflare.md)）
- ログインコードを送信するための本物の SMTP 認証情報

### B1. 配備ファイルを手に入れる

このリポジトリのチェックアウトから、または公開済みイメージの `/deploy` バンドルから:

```bash
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:<release-tag>
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:<release-tag> cp -rp /deploy/. /out/
```

`<release-tag>` を配備したいバージョンに置き換えてください。

### B2. 秘密情報と env ファイルを作る

```bash
cp .env.example .env.production
mkdir -p secrets
printf '%s\n' "$(openssl rand -hex 32)" > secrets/pg_password
chmod 600 .env.production secrets/pg_password
```

`secrets/pg_password` は Postgres のボリュームを最初に作るときに使います。後から変えても、DB のパスワードが自動的に変わるわけでは**ありません**。

`scripts/stack.sh prod` は、これらのファイルが不足している場合に一度だけ作成し、新しいランダムな秘密を生成するとともに `APP_PORT=4200`、`RUSTFS_PORT=9200`、`DIAGRAMS_PORT=8281` を固定して、3 つのスタックを共存させます。専用サーバーでは基本の既定値（`4000`、`9000`、`8081`）を設定し、プロキシをそちらに向けることができます。

### B3. `.env.production` を埋める

少なくとも次の値を設定してください（完全な一覧はリポジトリ内の `docs/env.md` を参照）:

| 変数 | 例 / 備考 |
| --- | --- |
| `APP_IMAGE` | `ghcr.io/sar-dev/agile:v0.0.3`（不変のタグを固定する）、またはソースからビルドする `jira-wiki:prod` |
| `DATABASE_URL` | `postgres://postgres:<pg_password>@postgres:5432/app` |
| `APP_URL` | `https://<domain>`（プロキシの公開オリジンと一致させること） |
| `AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY`、`JOB_SECRET` | 新しいランダムな秘密（`openssl rand -hex 32`） |
| `SMTP_*` | 本物のメールプロバイダーの設定（`SMTP_FROM` は自分のドメインにする） |
| `RUSTFS_ENDPOINT` | `http://rustfs:9000`（内部用） |
| `RUSTFS_PUBLIC_ENDPOINT` | `https://files.<domain>`（ブラウザから見える側。パスと `Host` をそのまま転送する） |
| `DIAGRAMS_URL` | `https://diagrams.<domain>`（図の編集に必須） |
| `TRUST_PROXY` | プロキシが `X-Forwarded-For` を上書きする場合のみ `1`。それ以外は `0` |

任意のブランディング変数（`APP_NAME`、`APP_TAGLINE`、`APP_LOGO_URL`、`APP_PRIMARY_COLOR`）と `CONTACT_EMAIL`（ランディングページの問い合わせ先）は今でもあとでも設定できます。

> `NODE_ENV=production` を維持してください。上書きするプロキシなしでアプリを直接公開する場合は、`TRUST_PROXY=0` のままにしてください。この場合、アドレス単位のレート制限は適用されないため、本番環境ではリバースプロキシを前段に置き、`TRUST_PROXY=1` を設定してください。

### B4. compose の接頭辞を定義する（何度も再利用します）

```bash
COMPOSE="docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml"
```

`$COMPOSE` を使う前に、新しいシェルセッションごとにこれを実行してください。

その後、イメージを取得します（`APP_IMAGE` を変えた後は再取得します）:

```bash
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
```

### B5. データのサービスを起動し、マイグレーションを実行する

```bash
$COMPOSE up -d postgres rustfs
$COMPOSE ps
$COMPOSE run --rm app node migrate.js
```

マイグレーションは意図的に手動（別の一度きりのコマンド）にしてあり、起動時には自動実行されません。

### B6. 最初のワークスペースとオーナーを作る

```bash
$COMPOSE run --rm app node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
```

### B7.（推奨）オーナーをシステム管理者にする

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com   # optional
```

### B8. アプリ、ワーカー、diagrams を起動する

```bash
$COMPOSE --profile diagrams up -d app worker diagrams
$COMPOSE ps
```

その後、HTTPS プロキシで次を転送するように設定します:
- `https://<domain>` → `127.0.0.1:4000`（または `APP_PORT`）
- `https://files.<domain>` → `127.0.0.1:9000`（または `RUSTFS_PORT`）、パスと `Host` は変更せずに
- `https://diagrams.<domain>` → `127.0.0.1:8081`（または `DIAGRAMS_PORT`）、アプリのオリジンからのフレーム表示のみ許可

完全な Cloudflare Tunnel の設定は [`cloudflare.md`](cloudflare.md) を参照してください。`DIAGRAMS_URL` がない場合、図の編集は無効のままです。

### B9. 検証する

```bash
curl -fsS http://127.0.0.1:4000/api/health
curl -fsS https://<domain>/api/health
```

その後 `https://<domain>` を開いてサインインし、簡単なスモークテスト（チケットを作成し、ファイルを添付し、図を挿入）を行ってください。

---

## 最初の起動のあと

1. 公開 URL を開き、B6 のオーナーのメールアドレスでサインインする（SMTP が動いていることの確認にもなります）。
2. 2FA を有効にした場合は、セットアップを完了する。
3. 最初の本物のプロジェクトを作り、**設定 → メンバー** からチームメンバーを招待する。
4. 主要なフローをスモークテストする: チケットの作成、コメント、添付ファイルのアップロード/ダウンロード、Wiki の公開、図の編集。
5. （推奨）`.env.production`、`secrets/pg_password` をバックアップし、最初の DB/オブジェクトストレージのバックアップを実行する。
6. （任意）ブランディングと AI の設定を構成する。

## ブランディング（自分のものにする）

イメージを再ビルドせずに、製品名、タグライン、ロゴ、プライマリカラーをカスタマイズできます。

| 変数 | 変わるもの | 備考 | 既定値 |
| --- | --- | --- | --- |
| `APP_NAME` | UI/タイトルの製品名 | 1〜40 文字 | `Agile` |
| `APP_TAGLINE` | タイトル/メタデータのタグライン | 120 文字まで | 組み込みの既定値 |
| `APP_LOGO_URL` | ナビバー/サインインに表示されるロゴ | 同一サイト内のパス、またはアプリ/ファイルのオリジン上の URL | `/logo.svg` |
| `APP_PRIMARY_COLOR` | ボタン/リンク/フォーカス/テーマの色 | `#rrggbb` | `#0f766e` |
| `CONTACT_EMAIL` | 公開ランディングページの問い合わせ先 | 有効なメールアドレス | `contact@example.com` |

ロゴを `./branding/` に置き（例: `branding/logo.svg`）、`APP_LOGO_URL=/branding/logo.svg` を設定して、app のコンテナを作り直します:

```bash
mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg
$COMPOSE up -d app
```

その後、ブラウザを強制再読み込みしてください。ロゴは同一サイト/オリジンの規則に照らして検証され、無効な値は既定のロゴにフォールバックします。

## デイ 2 の運用

パート B と同じ `$COMPOSE` の接頭辞を使います。

| 作業 | コマンド |
| --- | --- |
| ステータス / ヘルス | `$COMPOSE ps` · `curl -fsS https://<domain>/api/health` |
| ログ | `$COMPOSE logs -f app worker` |
| あるサービスを再起動 | `$COMPOSE restart app` |
| すべて停止 | `$COMPOSE down`（ボリューム/データは残る） |
| 更新 | バックアップ、新しいタグを取得、`APP_IMAGE` を設定、マイグレーションを実行、そのあと `up -d app worker` |
| ロールバック | 以前の `APP_IMAGE` を設定し、`up -d app worker`（必要なときだけ DB を復元） |
| バックアップ | `scripts/backup.sh` と `scripts/backup-rustfs.sh` |
| メールのテスト | `$COMPOSE run --rm app node cli.js test-email --to you@example.com` |
| ブランディングを変更 | ブランディングの環境変数を編集し、そのあと `$COMPOSE up -d app` |

> 本番のホストで `docker compose down -v` を決して実行しないでください。`-v` はデータベースと添付ファイルのボリュームを削除します。

### 無停止アップデート（Blue/Green）

単一の `app` コンテナを再作成すると、Next.js が起動する数秒だけ HTTP が途切れます。これを避けるには、オプションの `docker/docker-compose.bluegreen.yml` と `scripts/deploy-blue-green.sh`（イメージ内の `/deploy` にも同梱）を使います。ローカルの nginx `proxy` が `127.0.0.1:4000` を引き継ぐため、HTTPS トンネルの設定変更は不要です。エッジの `X-Forwarded-For` を保持するので、`TRUST_PROXY=1` のレート制限も実際のクライアント IP を見ます。

```bash
# 新しいイメージをリクエストを落とさずに配備:
APP_IMAGE=ghcr.io/sar-dev/agile:<新しいタグ> bash scripts/deploy-blue-green.sh
# 以前のバージョンに戻す（直前のタグを手元に残しておく）:
APP_IMAGE=ghcr.io/sar-dev/agile:<古いタグ> bash scripts/deploy-blue-green.sh --rollback
# 生成される proxy 設定を確認（変更なし）:
bash scripts/deploy-blue-green.sh --print-conf blue
```

スクリプトの流れ:

1. 基盤サービスと現在の `app` スロット、`proxy` を起動し、`node migrate.js` を一度だけ実行します。
2. **待機側**のスロット（青が有効なら `app-green`、緑が有効なら `app`）を新しい `APP_IMAGE` で起動し、`/api/health` が通るまで待ちます。
3. `.bluegreen/nginx.conf` を原子的に書き換えて `nginx -s reload`（処理中のリクエストを完了させてから切り替え）、有効スロットを `.bluegreen/active` に記録し、`BLUEGREEN_DRAIN` 秒待ってから `worker` を更新します。
4. 旧スロットも起動したまま維持するため、切り戻しは素早く行えます。

状態は `.env.production` の隣の `.bluegreen/`（git 管理外）に保存されます。任意の環境変数: `COMPOSE_PROJECT_NAME`（既定 `jira-wiki`）、`ENV_FILE`（`.env.production`）、`BLUEGREEN_STATE`（`.bluegreen`）、`BLUEGREEN_CONF`、`BLUEGREEN_DRAIN`（既定 `3`）。確認は `curl -fsS http://127.0.0.1:4000/healthz`、`cat .bluegreen/active`、公開ホストの `/api/health` で行います。

**注意:** 切り替え中は新旧のアプリが同時に動くため、マイグレーションは前一个バージョンと互換性を保ってください（破壊的な変更が必要な場合はバックアップから復元）。有効化後は `scripts/stack.sh prod up` と混ぜず、`scripts/deploy-blue-green.sh` を一貫して使ってください。

## トラブルシューティング

| 症状 | 考えられる原因と対処 |
| --- | --- |
| アプリがすぐに終了し、ログに `localhost:55432` とある | env ファイルがないか間違っている、あるいは `DATABASE_URL` が間違っている。コンテナのホスト名（例: `@postgres:5432`）を使い、常に `--env-file` を付ける。 |
| `postgres` unhealthy、またはパスワード認証に失敗 | ボリュームの作成後に `secrets/pg_password` を変えた。元の値に戻すか、ボリュームを作り直す（データは失われる）。 |
| イメージが見つからない / pull denied | `APP_IMAGE` が未設定か間違っている。`grep '^APP_IMAGE=' .env.production` で確認してもう一度 pull する。 |
| ポートがすでに使用中 | 別のプロセス/スタックがそのポートを使っている。それを停止するか、`APP_PORT` / `RUSTFS_PORT` / `DIAGRAMS_PORT` を調整する。 |
| HTTPS/証明書のエラー | プロキシが HTTPS を終端し、ループバックのポートへ転送する必要がある。`APP_URL` は公開オリジンと完全に一致させること。[`cloudflare.md`](cloudflare.md) を参照。 |
| 図のエディターが開かない | `diagrams` プロファイルを起動し、`diagrams.<DOMAIN>` を `127.0.0.1:8081`（または `DIAGRAMS_PORT`）へルーティングし、`DIAGRAMS_URL=https://diagrams.<DOMAIN>` を設定する。 |
| 添付ファイルが 403 で失敗する | `RUSTFS_PUBLIC_ENDPOINT` が間違っているか、プロキシが files ホスト側でパスまたは `Host` ヘッダーを書き換えている。事前署名付き署名はその両方を対象とする。 |
| ログインのメールが届かない | `SMTP_*` の値を確認し、`cli.js test-email` でテストする。ローカル開発では Mailpit を使う。 |
| 更新後にワーカーが止まる | `app` は再起動したが `worker` を再起動していない。`up -d app worker` を一緒に実行する。 |
| 更新後に古い UI が見える | ブラウザ/PWA のキャッシュが古い可能性がある。[ランブック](runbook.md)の PWA の注意事項を見る。 |
| ブランディングが変わらない | app を作り直し（`$COMPOSE up -d app`）して強制再読み込みする。ロゴのパス/オリジンと色の形式（`#rrggbb`）を確認する。 |

## あわせて読む

- [Cloudflare Tunnel](cloudflare.md) — サーバーのポートを開けずにセルフホストのスタックへ HTTPS を提供する
- [ランブック](runbook.md) — リリース、ロールバック、バックアップ/復元、運用
- [ユーザーガイド](user-guide.md) — Agile の日常的な使い方
- [アーキテクチャ](architecture.md) — アプリの構成
- [用語集](glossary.md) — わかりやすい言葉の定義
- `docs/env.md`（リポジトリ内） — 環境変数の完全なリファレンス
