---
source: docker.md
source_hash: fc8eb299cab64e93450c30e23ea336704f4fda4dfcebb2e7b0d3a9080a6572b5
---

# Docker で Agile を動かす

このガイドは、Docker Compose で Agile を動かすまでの手順を、順を追って案内します。

初めてのセットアップなら、ここに来たのは正解です。

- **ローカルで Agile を試したり開発したりするなら?** [パート A — ローカルの開発スタック](#part-a--local-dev-stack)から始めてください
- **ドメインのある本番サーバーに配備するなら?** [パート B — サーバーへの配備](#part-b--server-deployment)から始めてください
- **すでに動いているなら?** [最初の起動のあと](#after-the-first-launch)と[デイ 2 の運用](#day-2-operations)を見てください

起動後のリリース、バックアップ、ロールバックの詳細は[ランブック](runbook.md)を参照してください。環境変数の完全なリファレンスはリポジトリの `docs/env.md` にあります。

## 始める前に: 二つの構成（混ぜないでください）

| 構成 | 使う場面 | ここから |
| --- | --- | --- |
| **A. ローカルの開発スタック** | アプリを試す、ローカル開発、e2e テスト | パート A |
| **B. サーバーへの配備** | ドメインと HTTPS 付きの本番配備 | パート B |

## スタック（Docker が動かすもの）

`docker/docker-compose.yml`（プロジェクト名 `jira-wiki`）は次のサービスを定義します:

| サービス | イメージ | 役割 | ホストのポート |
| --- | --- | --- | --- |
| `app` | あなたのアプリのイメージ | Next.js サーバー（`node server.js`） | `127.0.0.1:4000` |
| `worker` | あなたのアプリのイメージ | バックグラウンドジョブ（`node worker.js`）: メール、ダイジェスト、スイープ | — |
| `caddy` | `caddy:2` | 公開の入口。HTTPS とセキュリティヘッダー | `80`、`443`（`.env.production` の `CADDY_HTTP_PORT` / `CADDY_HTTPS_PORT` で変更可能） |
| `postgres` | `postgres:16` | データベース | 内部のみ |
| `rustfs` | `rustfs/rustfs:1.0.7` | S3 互換の添付ファイルストレージ | 内部のみ |
| `clamav` | `clamav/clamav`（バージョン固定） | 任意のウイルススキャナー（`--profile security`） | 内部のみ |
| `drawio` | `jgraph/drawio`（バージョン固定） | 図表エディター（`--profile diagrams`）。本番では必須 | 内部のみ |
| `mailpit` | `axllent/mailpit`（開発のみ） | 送信メールをローカルで受け止める | `11025`（SMTP）、`11125`（Web UI）、ループバック |

データは名前付き Docker ボリューム（`pg_data`、`rustfs_data`、`clamav_data`、`caddy_data`、`caddy_config`）に保存されるので、`docker compose down` の後も残ります。

`app` サービスは、任意のブランディング用アセットのために `./branding`（`.env.production` の隣）を読み取り専用で `/app/public/branding` にバインドマウントします。

### 大半のセットアップの問題を防ぐ三つの規則

1. **コマンドは配備フォルダーで実行する**（`docker/` を含むフォルダー）。
2. **常に `--env-file .env.production` を付ける**。compose ファイルは env ファイルがなくても許容しているので、ファイルがないと気づかぬうちに悪い既定値（コンテナの中の `localhost` など）にフォールバックします。
3. **マイグレーションはアプリの起動時には自動では走らない**。イメージを変えたら `node migrate.js` を明示的に実行してください（パート B、手順 B5）。

---

## パート A — ローカルの開発スタック

<a id="part-a--local-dev-stack"></a>

### 必要なもの

- Docker Engine と Compose v2
- 空きポート: `80`、`443`、`4000`、`55432`、`9000/9001`、`11025/11125`

### A0. 最速の方法（コマンド一つ）

```bash
bash scripts/quickstart.sh
```

これは開発スタックを起動し、マイグレーションを適用し、`you@example.test` をオーナーとするワークスペースを作ります（`QUICKSTART_EMAIL` で変更できます）。

その後:
- <http://localhost:4000/login> を開く
- そのメールアドレスでサインインする
- Mailpit で 6 桁のコードを読む: <http://localhost:11125>

> チェックアウトからならローカルでビルドされます（`jira-wiki:dev`）。展開した `/deploy` バンドルからなら、代わりに公開済みのイメージを取得します:
> `APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh`

### A1. すべてを起動する（手動でスクリプトを実行する場合）

```bash
bash scripts/dev-up.sh
```

不足しているローカルファイルを作成し（既にあるものは作成しません）、そのあとスタックをビルドして起動します（`dev` プロファイルとホストのポート割り当てを含みます）。

作るもの:
- `secrets/pg_password`（開発専用のパスワード: `dev`）
- `.env.production`（`.env.example` から生成し、コンテナのホスト名と `APP_IMAGE` を設定）

### A2. 健康状態を確認する

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev ps
curl -fsS http://127.0.0.1:4000/api/health
```

`app` が `(healthy)` と表示されていれば OK です。

開く:
- アプリ（直接）: <http://localhost:4000>
- アプリ（Caddy 経由）: <http://localhost>
- Mailpit の受信箱: <http://localhost:11125>

### A3. デモデータを読み込む（推奨）

新しいスタックは、空のデータベース（ユーザーもワークスペースもない状態）から始まります。

```bash
pnpm install   # once, on a fresh checkout
pnpm migrate   # apply migrations to the Compose database
pnpm seed      # load rich demo data
```

`pnpm seed` はデモのユーザー、ワークスペース、プロジェクト、課題、Wiki の内容を作成します:
- `owner@example.test`（ワークスペースのオーナー）
- `member@example.test`（メンバー）
- `viewer@example.test`（メンバー）
- `admin@example.test`（システム管理者。ワークスペースには所属しない）

<http://localhost:4000/login> でサインインし、Mailpit からコードを取得します。

**注意:**
- `pnpm seed` は冪等です（再実行しても安全）。
- e2e テストが想定するより小さなフィクスチャには `pnpm seed:base` を使います。
- **`pnpm seed` を本番に対して実行しないでください。**

システム管理者は CLI でも管理できます:

```bash
pnpm cli promote-admin --email <email>
pnpm cli demote-admin --email <email>
```

### A4. 停止、再起動、リセット

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # stop containers (keep data)
$COMPOSE up -d         # start again
$COMPOSE down -v       # WARNING: deletes local DB + attachments volumes
```

`down -v` のあと、`dev-up.sh` に作り直させたい場合は `secrets/pg_password` と `.env.production` を削除してから A1 を再実行してください（デモデータが必要なら A3 も）。

### A5. 代替案: アプリはホストで、サービスは Docker で

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev up -d postgres rustfs mailpit
pnpm dev
```

ローカルのコードをすぐに再読み込みしたいときに便利です。

### A6. デモモード（社内デモのみ）

デモモードは、ローカルのデモをクリックだけで回りやすくします（デモアカウントとコードをあらかじめ埋め込む）。デモデータ（A3）が必要です。

```bash
echo 'DEMO_MODE=1' >> .env.production
$COMPOSE up -d app
```

`DEMO_MODE=1` のとき:
- ランディング/ログインの流れにデモ用のショートカットが表示される
- デモアカウントはメールボックスに触れずにサインインできる
- これらのデモアカウントにはサインインのレート制限が適用されない

**重要:** 本番や公開の配備で `DEMO_MODE` を決して有効にしないでください。

デモ環境をリセットするには:

```bash
DEMO_MODE=1 pnpm demo:reset
```

これはアプリのスキーマを消去して、デモデータを再シードします（意図的に破壊的な処理です）。誰もデモを使っていないときだけ実行してください。

---

## パート B — サーバーへの配備

<a id="part-b--server-deployment"></a>

### 必要なもの

- Docker Engine と Compose v2 のある Linux ホスト
- サーバーを指すドメイン（`A` レコード）
- ポート `80` と `443` の空き
- 次の両方の DNS:
  - `example.com`（アプリ）
  - `files.example.com`（Caddy 経由の添付ファイル/オブジェクトストレージ）

### B1. 配備ファイルを手に入れる

公開済みのイメージを取得し、同梱された配備バンドルを展開します:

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

### B3. `.env.production` を埋める

少なくとも次の値を設定してください（完全な一覧はリポジトリの `docs/env.md` を参照）:

| 変数 | 例 / 備考 |
| --- | --- |
| `APP_IMAGE` | `ghcr.io/sar-dev/agile:v0.0.3`（不変のタグを固定する） |
| `DATABASE_URL` | `postgres://postgres:<pg_password>@postgres:5432/app` |
| `APP_URL` | `https://example.com` |
| `DOMAIN` | `example.com`（Caddy が使用） |
| `AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY` | 新しいランダムな秘密（`openssl rand -hex 32`） |
| `SMTP_*` | 本物のメールプロバイダーの設定（`SMTP_FROM` は自分のドメインにする） |
| `RUSTFS_ENDPOINT` | `http://rustfs:9000`（内部用） |
| `RUSTFS_PUBLIC_ENDPOINT` | `https://files.example.com`（ブラウザから見える側） |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | 強い認証情報 |
| `DIAGRAMS_URL` | `https://diagrams.example.com`（図の編集に必須） |

任意のブランディング変数（`APP_NAME`、`APP_TAGLINE`、`APP_LOGO_URL`、`APP_PRIMARY_COLOR`）は今でもあとでも設定できます。

> `NODE_ENV=production` を維持してください。プロキシの信頼設定も提供されたままにしてください（Caddy が唯一の入口で、転送ヘッダーを設定します）。

### B4. compose の接頭辞を定義する（何度も再利用します）

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"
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

これは新規インストールのブートストラップ用の手段です（システム管理者がいれば、管理 UI からワークスペースを作ることもできます）。

### B7.（推奨）オーナーをシステム管理者にする

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com
```

`setup-admin-2fa` は任意です。2FA を有効にするまでは、メールで届くコードだけでも管理者はサインインできます。

### B8. アプリを起動する

```bash
$COMPOSE up -d app worker
$COMPOSE ps
```

図の編集を使う場合は、draw.io のサイドカーも起動します（Caddyfile は Compose ネットワーク経由で `diagrams.<DOMAIN>` をこのサービスにルーティングします）。

```bash
$COMPOSE --profile diagrams up -d diagrams
```

`diagrams.<DOMAIN>` の DNS をこのサーバーに向け（Caddy が HTTPS 証明書を発行します）、`.env.production` に `DIAGRAMS_URL=https://diagrams.<DOMAIN>` を設定してから `$COMPOSE up -d app` を実行します。`DIAGRAMS_URL` が未設定の場合、図の編集は無効のままです。

### B9. 検証する

```bash
curl -fsS http://127.0.0.1:4000/api/health
curl -I https://example.com
```

その後 `https://example.com` を開いてサインインし、簡単なスモークテスト（課題を作成し、ファイルを添付）を行ってください。

> DNS がホストを指し、ポート 80/443 に届くようになれば、Caddy は HTTPS の証明書を自動的に取得します。

---

## 最初の起動のあと

<a id="after-the-first-launch"></a>

コンテナを healthy にするのが第一歩です。次に、実際の人がサインインしてアプリを使えることを確かめます。

### ローカルのデモスタック（パート A）

1. <http://localhost:4000> を開き、サインインする。
2. `owner@example.test` を使い、Mailpit（<http://localhost:11125>）から 6 桁のコードを取得する。
3. デモのワークスペースを見て回る（プロジェクト、ボード、バックログ、Wiki、会議）。
4. 簡単なスモークテストを試す: 課題を作成し、コメントし、ファイルを添付し、Wiki の編集を公開する。
5. サインアウトし、必要なら他のデモユーザーも試す。

### 本番（パート B）

1. B6 のオーナーのメールアドレスでサインインする（SMTP が動いていることの確認にもなる）。
2. 2FA を有効にした場合は、セットアップを完了する。
3. 最初の本物のプロジェクトを作る。
4. **設定 → メンバー** からチームメンバーを招待する。
5. 主要なフローをスモークテストする: 課題の作成、コメント、添付ファイルのアップロード/ダウンロード、Wiki の公開。
6. （推奨）`.env.production` と `secrets/pg_password` をバックアップし、最初の DB/オブジェクトストレージのバックアップを実行する。
7. （任意）ブランディングと AI の設定を構成する。

---

## ブランディング（自分のものにする）

イメージを再ビルドせずに、製品名、タグライン、ロゴ、プライマリカラーをカスタマイズできます。

| 変数 | 変わるもの | 備考 | 既定値 |
| --- | --- | --- | --- |
| `APP_NAME` | UI/タイトルの製品名 | 1〜40 文字 | `Agile` |
| `APP_TAGLINE` | タイトル/メタデータのタグライン | 120 文字まで | 組み込みの既定値 |
| `APP_LOGO_URL` | ナビバー/サインインに表示されるロゴ | サイト内のロゴのパス、またはアプリ/ファイルのオリジンの URL | `/logo.svg` |
| `APP_PRIMARY_COLOR` | ボタン/リンク/フォーカス/テーマの色 | `#rrggbb` | `#0f766e` |

### ブランディングの簡単な手順

1. `.env.production` を編集する（例: `APP_NAME=Acme Work`、`APP_PRIMARY_COLOR=#2563eb`）。
2. ロゴを `./branding/` に置き（例: `./branding/logo.svg`）、`APP_LOGO_URL=/branding/logo.svg` を設定する。
3. app のコンテナを作り直す:

```bash
mkdir -p branding
$COMPOSE up -d app
```

4. ブラウザを強制再読み込みする（必要ならインストールした PWA も）。

**注意:**
- ロゴは検証されます（同一サイト内のパス、またはアプリ/ファイルのオリジンの URL）。無効な値は既定のロゴにフォールバックします。
- メールの送信元のブランディングは別です（`SMTP_FROM`）。
- ファビコンとインストール済みアプリのアイコンファイルは、これらの環境変数では変わりません。
- バインドマウントのないホスト（例: Vercel。リポジトリの `docs/vercel.md` を参照）では、許可されたオリジンにロゴをホストし、`APP_LOGO_URL` をそれを指すようにしてください。

---

## デイ 2 の運用

<a id="day-2-operations"></a>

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

---

## トラブルシューティング

| 症状 | 考えられる原因と対処 |
| --- | --- |
| アプリがすぐに終了し、ログに `localhost:55432` とある | `.env.production` がないか間違っている、あるいは `DATABASE_URL` が間違っている。コンテナのホスト名（例: `@postgres:5432`）を使い、常に `--env-file .env.production` を付ける。 |
| `postgres` unhealthy、またはパスワード認証に失敗 | ボリュームの作成後に `secrets/pg_password` を変えた。元の値に戻すか、ボリュームを作り直す（データは失われる）。 |
| イメージが見つからない / pull denied | `APP_IMAGE` が未設定か間違っている。`grep '^APP_IMAGE=' .env.production` で確認してもう一度 pull する。 |
| ポートがすでに使用中（`80/443/4000`） | 別のプロセス/スタックがそのポートを使っている。それを停止するか、ポートを変える。 |
| HTTPS/証明書のエラー | アプリ、`files.`、`diagrams.` のホストの DNS がサーバーを指し、ポート 80/443 に届く必要がある。`DOMAIN` は `APP_URL` と一致させること。 |
| 図のエディターが開かない | サイドカーを起動し（`$COMPOSE --profile diagrams up -d diagrams`）、`diagrams.<DOMAIN>` の DNS をサーバーに向け、`.env.production` に `DIAGRAMS_URL=https://diagrams.<DOMAIN>` を設定して `$COMPOSE up -d app` を実行する。`http://diagrams:8080` のような内部ホスト名は本番では拒否され、ブラウザからも到達できない。 |
| 添付ファイルが 403 で失敗する | `RUSTFS_PUBLIC_ENDPOINT` が間違っているか、`files.` の DNS がない。files ホストのパスを Caddy で取り除かないこと。 |
| ログインのメールが届かない | `SMTP_*` の値を確認し、`cli.js test-email` でテストする。ローカル開発では Mailpit を使う。 |
| 更新後にワーカーが止まる | `app` は再起動したが `worker` を再起動していない。`up -d app worker` を一緒に実行する。 |
| 更新後に古い UI が見える | ブラウザ/PWA のキャッシュが古い可能性がある。[ランブック](runbook.md)の PWA の注意事項を見る。 |
| ブランディングが変わらない | app を作り直し（`$COMPOSE up -d app`）して強制再読み込みする。ロゴのパス/オリジンと色の形式（`#rrggbb`）を確認する。 |

## あわせて読む

- [ランブック](runbook.md) — リリース、ロールバック、バックアップ/復元、運用
- [ユーザーガイド](user-guide.md) — Agile の日常的な使い方
- [アーキテクチャ](architecture.md) — アプリの構成
- [用語集](glossary.md) — わかりやすい言葉の定義
- `docs/env.md`（リポジトリ内） — 環境変数の完全なリファレンス

## 1台で3つのスタックを動かす

| | 開発 | ローカルビルド | 本番 |
| --- | --- | --- | --- |
| 起動 | `scripts/stack.sh dev up` の後に `pnpm dev` | `scripts/stack.sh local up` | `scripts/stack.sh prod up` |
| アプリ | `http://localhost:4000` | `http://127.0.0.1:4100` | `http://prod.localhost:4200` |
| env ファイル | `.env` | `.env.docker-local` | `.env.production` |
| ファイルストレージ | `9000` | `9100` | `9200` |
| メール画面 | `11125` | `11126` | お使いの SMTP サービス |

Compose プロジェクトとボリュームはそれぞれ別です。ブラウザのセッション Cookie が上書きし合わないように、ホスト名も分けています。本番にサインインする前に、`.env.production` の SMTP の値を設定してください。
