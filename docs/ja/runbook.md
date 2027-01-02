---
source: runbook.md
source_hash: ebc6d58871ae21702314fa40101d6c3f0854a1c940408820263d9dc121bbe734
---

# ランブック（運用ガイド）

このガイドは、Agile をサーバーで運用する方（セルフホストの Docker 構成）向けです。

対象は運用開始後（day-2）の作業です: リリース、バックアップ／リストア、ロールバック、ヘルスチェック、運用時のトラブルシューティング。**初回インストール**の場合は、先に [Docker で Agile を動かす](docker.md) を読んでから、ここに戻ってください。

> **ヒント:** 用語に馴染みがない場合は、[用語集](glossary.md) が役立ちます。

## クイックナビゲーション

| やりたいこと | 参照先 |
| --- | --- |
| 初回セットアップを行う | [初回セットアップ](#first-setup) |
| 新しいバージョンを公開・配備する | [リリース](#release) |
| リリース後にインストール可能なアプリ（PWA）を確認する | [インストール可能なアプリ（PWA）](#installable-app-pwa) |
| データをバックアップ・リストアする | [バックアップとリストア](#backup-and-restore) |
| 失敗したリリースを取り消す | [ロールバック](#rollback) |
| 稼働中のアプリを監視・デバッグする | [運用](#operations) / [デバッグ](#debugging) |

---

## 配備上の注意（重要）

- **公開されるポートはすべてループバックにバインドされます。** アプリの前面に HTTPS プロキシ（例: [Cloudflare Tunnel](cloudflare.md)）を配置してください。Postgres / RustFS は Docker ネットワーク内に留まります。
- **マイグレーションは手動です。** アプリの起動時にマイグレーションが実行されることを前提にしないでください。
- **イメージタグを固定してください。** 本番では不変のリリースタグ（`:latest` ではなく）を使用します。
- **本番で `docker compose down -v` を実行しないでください。** DB と添付ファイルのボリュームが削除されます。

---

## 公開イメージでのクイックスタート

各リリースでは `ghcr.io/sar-dev/agile:<tag>`（安定リリースには `:latest` も）が公開されます。これは [初回セットアップ](#first-setup) の短縮版です。

```bash
# 0) Extract deployment files from the published image (no repo checkout needed)
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:v0.0.3
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:v0.0.3 cp -rp /deploy/. /out/

# 1) Create env + DB password secret
cp .env.example .env.production          # fill in real values (see docs/env.md in the repo)
mkdir -p secrets && printf '%s\n' '<db password>' > secrets/pg_password
# In .env.production set at least:
#   APP_IMAGE=ghcr.io/sar-dev/agile:v0.0.3
#   DATABASE_URL=postgres://postgres:<db password>@postgres:5432/app
#   APP_URL=https://<domain>  DOMAIN=<domain>
#   AUTH_SECRET=... TOTP_ENC_KEY=... AI_ENC_KEY=...
#   SMTP_*  RUSTFS_* (RUSTFS_PUBLIC_ENDPOINT=https://files.<domain>)

# 2) Pull the image and define a compose prefix
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"

# 3) Start data services and run migrations
$COMPOSE up -d postgres rustfs
$COMPOSE run --rm app node migrate.js

# 4) Create first workspace + system admin
$COMPOSE run --rm app node cli.js create-workspace --name "My Workspace" --owner-email you@example.com --owner-name "You"
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com   # optional

# 5) Start the app
$COMPOSE up -d app worker
```

`https://<domain>` を開いてください（HTTPS プロキシが TLS を終端します。詳細は [cloudflare.md](cloudflare.md) を参照）。

イメージには `server.js`、`worker.js`、`cli.js`、`migrate.js`、同梱のインポーター（`import.js`）、および `/deploy` 以下の配備バンドルが含まれます。

**アップグレード（短縮版）:** バックアップを取り、新しいタグを pull し、`APP_IMAGE` を設定してマイグレーションを実行し、その後に `up -d app worker` します。  
**ロールバック（短縮版）:** 以前の `APP_IMAGE` に戻して `up -d app worker` します（DB のリストアは必要な場合のみ）。

> **v1.0.0 の破壊的変更（マイグレーション履歴の圧縮）**
>
> v1.0.0 より前に作成されたデータベースには、新しいベースラインをそのまま適用できません。そのようなデータベースをアップグレードするには:
> 1. バックアップを取る
> 2. 新しい空のデータベースを作成する
> 3. 空の DB に対して新しいマイグレーションを適用する
> 4. 古い DB から**データのみ**のダンプをリストアする（`drizzle.__drizzle_migrations` を除外）
> 5. アプリを起動し、`/api/health` を確認する
>
> 新規インストールは影響を受けません。

---

## draw.io（図表の編集）

図表の編集は本番で必須の機能です。

- `drawio` サービスを HTTPS プロキシの背後で専用ホスト上で実行します。
- `DIAGRAMS_URL` にその HTTPS URL を設定します。
- 図が開かない場合は、コンテナのヘルス、DNS／ホストのルーティング、および `DIAGRAMS_URL` が実際のオリジンと完全に一致しているかを確認してください。

---

## 初回セットアップ

<a id="first-setup"></a>

初回インストールの詳しい手順は [Docker で Agile を動かす](docker.md)（パート B）を参照してください。以下は運用担当者向けの簡易チェックリストです:

1. 配備バンドルを展開する（またはチェックアウトを使う）し、`.env.production` を設定する（秘密情報、ドメイン、SMTP、ストレージなど）。
2. `secrets/pg_password` を作成して保護する（`chmod 600`）。
3. イメージを取得し、`APP_IMAGE` を不変のリリースタグに固定する。
4. マイグレーションを実行する: `$COMPOSE run --rm app node migrate.js`
5. 最初のワークスペースを作成する: `cli.js create-workspace ...`
6. サービスを起動する: `$COMPOSE up -d app worker`
7. 最初のシステム管理者に昇格させる: `cli.js promote-admin --email ...`
8. （任意）管理者の 2FA を事前登録する: `cli.js setup-admin-2fa --email ...`

ローカル開発には `scripts/stack.sh dev up` を使用します（[Docker で Agile を動かす](docker.md)、パート A を参照）。

---

## アップグレード時: システム管理者を全ワークスペースから外す

システム管理者はワークスペースのメンバーシップを持ちません。マイグレーションは新規追加を防ぎますが、既存の行は削除しません（アプリは既存の行を無視します）。`migrate.js` の実行後に次を行います。

1. 一覧表示: `$COMPOSE run --rm app node cli.js admin-memberships`
2. 管理者が唯一の有効なオーナーである場合は、別のアカウント（別のメールアドレス）を任命します: `cli.js set-owner --workspace <slug> --email <email> [--name "<名前>"]`
3. 残りを削除します: `cli.js remove-admin-memberships --email <管理者のメール>`。プロジェクトとスペースのメンバーシップも削除し、保留中の招待と API トークンを失効させ、カレンダーフィードのリンクを消去します。表示された自動化ルールは担当者を変更してください。

以前は、ワークスペースを作成した管理者にセットアップリンクが表示されていました。悪用の可能性がある場合は、監査ログの `workspace:create` と該当オーナーのセッションを確認してください。

---

## リリース

<a id="release"></a>

### CI（すべて緑であるべきもの）

CI は `develop` と `main` へのプルリクエスト、`main` への push、リリース公開、手動実行で動きます。lint/typecheck、テスト、Docker イメージ、スクリーンショット、Compose スタックを検証し、最後に `CI passed` ゲートがあります。Playwright は実行されないため、`pnpm e2e` は手元で実行してください。

保護されたブランチでは、必須ステータスチェックに `CI passed` を指定してください。

### リリースの公開

- リリースは `main` から作成します。
- HEAD が `origin/main` でない場合、`scripts/release.sh` は実行を拒否します。
- GitHub リリースを公開するとリリースワークフローが起動し、チェック通過後にイメージが GHCR へ公開されます。
- リリースタグは PWA サービスワーカーのバージョンスタンプにも使用されます。

手動ビルド／push の例:

```bash
docker login ghcr.io
scripts/release.sh --version v0.0.3 --push --latest
```

`--push` を省略するとローカルビルドになります。必要に応じて `IMAGE_NAME` / `REGISTRY` を設定してください。

### サーバーへのロールアウト（推奨順序）

1. **まずバックアップ**を取り（`scripts/backup.sh`）、ダンプをホスト外へコピーします。
2. 新しいイメージタグを取得し、`APP_IMAGE` を更新します。
3. マイグレーションを実行します（一度きり）:
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml run --rm app node migrate.js
   ```
4. app + worker を再起動します:
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker
   ```
5. `/api/health` が `200` を返すまで待ちます。
6. スモークテスト: サインイン、ボードを開く、テスト用 Ticket を作成／削除する。
7. メールを確認します（例: `node cli.js test-email --to <address>`）。

---

## インストール可能なアプリ（PWA）

<a id="installable-app-pwa"></a>

Agile は PWA としてインストールできます（デスクトップ／モバイル）。追加の配備コンポーネントは不要です。

### 要件

- アプリを **HTTPS** で配信する（HTTPS プロキシが対応します）。
- `/sw.js`、`/manifest.webmanifest`、`/offline.html`、`/icons/*` をブロックしたり書き換えたりしない。
- `/sw.js` を強くキャッシュしない（`no-cache` が期待されます）。

### 更新の仕組み

各リリースはサービスワーカーにリリースバージョンのスタンプを押します。ブラウザーは次回の訪問時に新しいワーカーを拾い、古いキャッシュを自動で削除します。

`release.sh` を経由しないビルドには `dev` のスタンプが付きます。

### リリース後の確認（簡易）

1. `https://<domain>/manifest.webmanifest` を開く（名前／アイコンが正しいこと）。
2. `https://<domain>/sw.js` を開き、バージョンがリリースタグであることを確認する（`__APP_VERSION__` でも `dev` でもないこと）。
3. Chrome DevTools → Application で:
   - Manifest にエラーがない
   - サービスワーカーが有効化／稼働している
4. Network タブで Offline を有効にして再読み込み: オフラインページが表示されること（プライベートなワークスペースの内容ではないこと）。

### PWA のトラブルシューティング

| 症状 | 考えられる原因 / 対処 |
| --- | --- |
| インストールの選択肢が出ない | HTTPS ではない、プライベートウィンドウ、または manifest／アイコンのエラー |
| `sw.js` に `__APP_VERSION__` が表示される | 通常の Docker ビルド経由でイメージが作られていない。`scripts/release.sh` で再ビルドする |
| 本番で `sw.js` に `dev` が表示される | `APP_VERSION` なしでビルドされた。リリースタグを付けて再ビルドする |
| ユーザーが古いバージョンを見る | `/sw.js` がプロキシ／CDN にキャッシュされている可能性。アプリを閉じて開き直してもらう |
| ユーザーが古いデータを報告する | SW はワークスペースデータをキャッシュしない。通常のアプリ／データの問題を調査する |

### PWA のロールバック／無効化に関する注意

- **ロールバック:** 通常のアプリのロールバックで対応できます。古いイメージにはそのイメージ自身の SW バージョンスタンプが含まれています。
- **緊急時の無効化:** `sw.js` が自己登録解除するイメージを配備します。`sw.js` を削除するだけでは、すでにインストール済みのクライアントには効きません。

---

## Jira と Confluence からの移行

インポーターは HTTP ではなく、サーバー上（CLI）で実行します。

### 前提条件

- 環境変数にソースの認証情報を設定する（該当する Atlassian Cloud / Data Center）
- リハーサルと切り替え用の**新規の空ワークスペース**
- インポートのキャッシュ／添付ファイル用の十分なディスク容量

### よく使うコマンド

```bash
# Dry run (no writes)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --dry-run
node cli.js import --source confluence --input <dir> --workspace <slug> --dry-run

# Import (idempotent)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --user <owner-email> --verify
node cli.js import --source confluence --input <dir> --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source confluence --base-url https://site.atlassian.net --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source jira --base-url https://site.atlassian.net --project ENG --workspace <slug> --user <owner-email> --create-users
```

ソースのチェックアウトからは、`pnpm run import <オプション>` でインポーターをビルドして実行できます（`run` のない `pnpm import` は pnpm の別の組み込みコマンドです）。REST インポートでは `--input` の代わりに `--base-url` を指定します。ドライランには `--input` が必要です。Jira の CSV インポートではチケットのリンクと添付ファイルは取り込まれないため、必要な場合は REST を使ってください。

### デモデータで試す

合成の Jira プロジェクトと Confluence スペースが `tests/import/fixtures/demo/small/` にコミットされています。ソースのチェックアウトからローカルのデータベースに取り込むには、Postgres とオブジェクトストレージを起動し、`.env` を設定した状態で次を実行します。

```bash
pnpm migrate && pnpm seed          # "demo" ワークスペースと owner@example.test を作成
pnpm storage:ensure                # 添付ファイルにはバケットが必要
pnpm import:build

node cli.js import --source jira --input tests/import/fixtures/demo/small --workspace demo --dry-run
node cli.js import --source jira --input tests/import/fixtures/demo/small --workspace demo --user owner@example.test --verify
node cli.js import --source confluence --input tests/import/fixtures/demo/small --workspace demo --user owner@example.test
```

REST 経由を試すには、別のターミナルで `pnpm import:mock --port 4010` を実行してモックの Atlassian サーバーを起動し、`--input <dir>` を `--base-url http://localhost:4010` に置き換えて、`--project ENG`（Jira）または `--space-key DOCS`（Confluence）を追加します。以前の CSV インポートと混ざらないように、空のワークスペースを使ってください。

より大きなデータが必要な場合は、`pnpm import:fixtures --size medium --seed 42`（または `large`）を実行します。

### リハーサルのチェックリスト

1. 本番と同規模のバックアップを検証用 DB にリストアする。
2. 新しいワークスペースへフルインポートを実行する。
3. 所要時間、オブジェクトストレージの増加量、生成されたレポートを記録する。
4. 件数を確認し、Ticket／ページ／添付ファイルを抜き取りチェックする。
5. 2 回連続で一貫した結果が得られるまで繰り返す。

### 切り替え（カットオーバー）のチェックリスト

1. メンテナンスを告知し、ソース側を読み取り専用にする。
2. 新しいバックアップを取る。
3. 最終インポート（または差分更新）を実行して検証する。
4. Agile の通常の招待フローでユーザーを招待する。

### ロールバック（移行固有）

インポートしたコンテンツは専用のワークスペースに置かれるため、そのワークスペースをアーカイブして、引き続き元のシステムを利用できます。共有データに影響があった場合は、切り替え前のバックアップをリストアしてください。

---

## バックアップとリストア

<a id="backup-and-restore"></a>

### バックアップ

- **Postgres:** `scripts/backup.sh` が `pg_dump -Fc` 形式のバックアップを作成します（既定は `backups/`）。
- `scripts/backup.sh --prune` で古いローカルダンプを削除します（ホスト外のコピーも残しておいてください）。
- 毎夜のバックアップをスケジュールし、失敗時にアラートを出します。
- **RustFS／オブジェクトストレージ:** `scripts/backup-rustfs.sh` がバケットをミラーします（添付ファイルは Postgres ダンプには含まれません）。

> Postgres ダンプには暗号化された AI API キーが含まれます。別のサーバーへリストアするには同じ `AI_ENC_KEY` が必要です。

### リストア

- **安全に検証（非破壊）:** `scripts/restore.sh <backup.dump>` は検証用 DB へリストアします。
- **本番を置き換える（破壊的）:** `scripts/restore.sh <backup.dump> --replace`（`replace` と入力する必要があります）。

置き換え処理では app / worker を停止し、リストアしてから再度起動します。

### リストアのテスト（定期的に実施）

一度もリストアしたことのないバックアップは、バックアップではありません。毎月テストしてください:
- 最新のダンプを検証用 DB にリストアする
- ログイン、Ticket、および RustFS ミラーからリストアされた添付ファイルを確認する
- 結果を記録する

---

## REST API (v1)

- ベースパス: `/api/v1`
- OpenAPI 仕様: `/api/v1/openapi.json`
- 認証: ワークスペース単位の Bearer トークン（`Authorization: Bearer agt_...`）、読み取り／書き込みスコープ
- トークンは一度だけ表示され、ハッシュ化して保存され、即座に失効できます

例:

```bash
curl -H "Authorization: Bearer $TOKEN" https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/tickets?open=1
```

Ticket 作成の例:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"From CI","type":"task","priority":"high"}' \
  https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/tickets
```

---

## ロールバック

<a id="rollback"></a>

1. `APP_IMAGE` を前のリリースタグに戻します。
2. app + worker を再作成します:
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker
   ```
3. `/api/health` を確認します。

DB バックアップのリストアは、マイグレーションによって破壊的／データ破壊的な変更があった場合のみ行ってください。ロールバック時に `down -v` は決して使わないでください。

---

## 運用

<a id="operations"></a>

- **ヘルス:** `https://<domain>/api/health`（`200` は正常、DB チェック失敗時は `503`）
- **ログ:** stdout へ JSON 形式（Compose のログローテーション設定済み）
- **Worker:** メールジョブ、ダイジェスト／スイープ、クリーンアップ（および関連するバックグラウンド処理）を担当
- **シークレットのローテーション:** `AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY` のローテーションはユーザーに影響します（セッション／コード／2FA／AI キー） — 十分に計画してください
- **画像／動画／ウイルス設定:** 管理者設定で構成します。一部の処理は worker で実行されます

---

## エラー報告

任意の機能で、初期状態では無効です。アプリとワーカーは Sentry 互換サーバーへエラーを送ります。Compose のオーバーレイ `docker/docker-compose.errors.yml` で、[Bugsink](https://www.bugsink.com/docs/) をスタックと並べて実行できます。

**送るもの:** Next.js が捕捉したサーバーエラー、アプリのロガーとワーカーの `error`・`fatal` ログすべて、未捕捉の例外。各イベントに含まれるのは、エラーの型、メッセージ、スタック、ログメッセージです。メールアドレスと失敗したクエリの値は取り除きます。リクエストのデータ、ユーザー情報、ログのフィールドは送りません。

**送らないもの:** ブラウザーのエラー、`warn` ログ、`console.error`、`cli.js` と `migrate.js` の失敗。

設定手順（本番の場合。他のスタックでは `$dc` の代わりに `bash scripts/stack.sh <mode> -f docker/docker-compose.errors.yml` を使います）:

```bash
dc="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/docker-compose.errors.yml"

# 1. .env.production に BUGSINK_SECRET_KEY、BUGSINK_ADMIN_PASSWORD、BUGSINK_DB_PASSWORD を設定します。

# 2. Bugsink 用のデータベースを一度だけ作成します。パスワードは BUGSINK_DB_PASSWORD と同じにします。
$dc up -d --wait postgres
$dc exec postgres psql -U postgres \
  -c "CREATE ROLE bugsink LOGIN PASSWORD '<BUGSINK_DB_PASSWORD>'" \
  -c "CREATE DATABASE bugsink OWNER bugsink"

# 3. Bugsink を起動します。
$dc up -d bugsink
```

4. `http://localhost:8000` を開き（`stack.sh` の local は `8100`、prod は `8200`）、`admin` でログインしてプロジェクトを作成します。
5. DSN を `SENTRY_DSN` にコピーし、`localhost:<ポート>` を `bugsink:8000` に置き換えます。
6. アプリとワーカーを作り直します: `$dc up -d app worker`

イメージは、エラー報告を含むバージョンからビルドされている必要があります。

- ダッシュボードはループバックのみで待ち受けます。リモートサーバーでは SSH トンネルを使います: `ssh -L 8000:localhost:8000 user@server`
- `scripts/backup.sh` は `bugsink` データベースをダンプしません。
- 無効にするには、`SENTRY_DSN` を空にして `app` と `worker` を作り直し、`$dc stop bugsink` を実行します。

---

## デバッグ

<a id="debugging"></a>

### ログ

app / worker のログは JSON（pino）です。本番の既定レベルは `info` です。

```bash
docker compose --env-file .env.production -f docker/docker-compose.yml logs -f app worker
```

ヒント:
- 予期しないアクションエラーは `Unexpected server action failure` を探してください。
- ジョブのトレースはリクエスト／ジョブ ID（`x-request-id` / `requestId`）で追えます。

### 失敗したジョブ (pg-boss)

```sql
select name, state, retry_count, created_on, completed_on, output
from pgboss.job
where state in ('failed', 'retry')
order by created_on desc
limit 20;
```

### 遅いクエリ（開発／検証環境のみ）

```sql
ALTER DATABASE app SET log_min_duration_statement = '200ms';
```

本番と同等のデータに対して慎用してください（機微なパラメーターを含む実本番データに対して、軽い気持ちで実行しないでください）。リセットするには:

```sql
ALTER DATABASE app RESET log_min_duration_statement;
```

### ローカルでの再現

```bash
bash scripts/stack.sh dev up
pnpm migrate
pnpm seed
pnpm dev
```

単一のテストファイルを実行するには:

```bash
pnpm vitest run tests/<path>
```

---

## 本番検証チェックリスト

メジャーリリースの前に、分離された Compose プロジェクトでこれを実行します（自動テストに加えて）。

| 確認項目 | 期待される結果 |
| --- | --- |
| ランブックのスモーク | マイグレーション + CLI ブートストラップ + 管理者ログイン + 招待／承認 + Ticket の作成／アーカイブが動く |
| ヘッダー | アプリのページおよび API ルートにセキュリティヘッダー／CSP が存在する |
| `files.` ホスト | パスと `Host` を変更しない HTTPS プロキシ経由で、署名付き URL によるアップロード／ダウンロードが動く |
| Worker の再起動 | キューに入ったジョブが worker 再起動後に配信される |
| バックアップ／リストア | リストアした検証用 DB が動く。添付ファイルのリストアも動く |
| ロールバック | 前 → 次 → 前のイメージで動く。ヘルスが 200 を返す |
| ヘルス | 通常は 200、Postgres 停止時は 503、復旧後は 200 |

該当する場合は、メジャーリリース前に `E2E_LOAD=1` の負荷確認も実行してください。

## 保存された AI チャット

プロジェクトチャットの質問と回答は `ai_chats` と `ai_chat_messages` に平文で保存されるため、データベースのバックアップにも含まれます。日次クリーンアップは、最後のメッセージから 90 日が経過したチャットを削除します。また、保存されるのは 1 人あたりプロジェクトごとに最新の 50 件のみで、ワークスペースから退出または削除されると、そのワークスペースのチャットはただちに削除されます。

チャットを削除しても、それ以前に取得したダンプからは消えません。そのバックアップを整理するまで残り、リストアすると次のクリーンアップまたは削除まで復活します。ダンプは機密データとして扱ってください。
