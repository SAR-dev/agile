---
source: docker.md
source_hash: 92f8f85c92d73b13e7c9a344f04027cf57335df8350287c34e8863938475c624
---

# Docker で動かす

このガイドは、何もない状態から Docker Compose で動くアプリまでを案内します。配備の入口です。うまく起動したあとにだけ関係する話（リリース、PWA の確認、バックアップの予定、ロールバックの方針）は [`runbook.md`](runbook.md) に、環境変数のすべては [`env.md`](env.md) にあります。

二つの違う構成があります。それぞれの env ファイルを混ぜないでください:

| 構成 | 使う場面 | ここから |
| ---- | ---- | ---- |
| **A. ローカルの開発スタック** | アプリを試す、開発する、e2e のテスト | パート A |
| **B. サーバー** | ドメインのある実際の配備 | パート B |

**このガイドの内容:** スタックとそのサービス、パート A（ローカルの開発スタック）、パート B（サーバーへの配備）、最初の起動のあとにすること、ブランディング、運用、トラブルシューティング。

## スタック

`docker/docker-compose.yml`（プロジェクト名 `jira-wiki`）が定義するもの:

| サービス | イメージ | 仕事 | ホストのポート |
| ---- | ---- | ---- | ---- |
| `app` | あなたのアプリのイメージ | Next.js のサーバー（`node server.js`） | `127.0.0.1:4000` |
| `worker` | あなたのアプリのイメージ | バックグラウンドのジョブ（`node worker.js`）: メール、ダイジェスト、定期処理 | — |
| `caddy` | `caddy:2` | 唯一の公開入口。HTTPS とセキュリティのヘッダー | `80`、`443`（`.env.production` の `CADDY_HTTP_PORT` / `CADDY_HTTPS_PORT` で変えられます。例: 80 番が使えない Windows/WSL2） |
| `postgres` | `postgres:16` | データベース | —（Compose 内の `postgres:5432`） |
| `rustfs` | `rustfs/rustfs:1.0.7` | S3 互換の添付ファイルの保管 | —（Compose 内の `rustfs:9000`） |
| `clamav` | `clamav/clamav`（固定） | アップロードのウイルス検査（任意、`--profile security`） | —（Compose 内の `clamav:3310`） |
| `drawio` | `jgraph/drawio`（固定） | 図の編集（`--profile diagrams`） | —（Compose 内の `drawio:8080`） |
| `mailpit` | `axllent/mailpit`（開発のみ） | メールを送らずに受け取る | `11025`（SMTP）、`11125`（ウェブ UI）、ループバック |

データは名前付きのボリューム（`pg_data`、`rustfs_data`、`clamav_data`、`caddy_data`、`caddy_config`）にあり、`docker compose down` でも残ります。`app` のサービスは `./branding`（`.env.production` の隣）を読み取り専用で `/app/public/branding` にバインドマウントします。ここに[ブランディング](#branding-make-it-your-own)のロゴを置き、使わなければ空のままで構いません。アプリ/ワーカーのイメージは `.env.production` の `APP_IMAGE` で選び、既定の `jira-wiki:dev` はこのリポジトリからビルドされます。基本の `docker/docker-compose.yml` には `build:` がないので、公開されたイメージだけで動きます。ローカルのソースからのビルドは `docker/docker-compose.build.yml` を重ねます。公開されたイメージは配備用の一式（この Compose ファイル、`Caddyfile`、`.env.example`、運用のスクリプト）を `/deploy` に同梱するので、サーバーにこのリポジトリのチェックアウトは要りません（パート B の B1）。

**混乱を防ぐ三つの規則:**

1. 以下のコマンドはすべて**配備のフォルダー**（`docker/` を含むフォルダー）で実行してください。ローカル開発ならチェックアウト、サーバーなら `/deploy` の一式を展開したフォルダーです。Compose のファイルのパスはそこからの相対です。
2. 常に `--env-file .env.production` を付けてください。compose ファイルは env ファイルを `required: false` にしているので、ファイルがないと黙って失敗し、コンテナはコードの既定値（コンテナの中の `localhost`）に落ちます。よくある「データベースに接続できない」罠です。
3. マイグレーションはアプリの起動時には走りません。イメージを変えたら、新しいアプリを起動する前に `node migrate.js` を明示的に実行してください（B5）。

## パート A: ローカルの開発スタック

Docker Engine と Compose v2 のプラグインが必要で、マシンで 80、443、4000、55432、9000/9001、11025/11125 のポートが空いている必要があります。

**A0. 一番速い方法: スクリプト一つ**

```bash
bash scripts/quickstart.sh
```

これは `scripts/dev-up.sh`（A1）を実行し、マイグレーションを適用し、`you@example.test`（`QUICKSTART_EMAIL` で変えられます）をオーナーとするワークスペースを、アプリのイメージにすでに入っているものをだけで作ります。何度実行しても安全です。<http://localhost:4000/login> を開き、そのアドレスを入れて、Mailpit（<http://localhost:11125>）で 6 桁のコードを読みます。ランディングページの「Run it locally」と `/docs/docker` にこのコマンドが出ています。既定のアドレスは、あとで A3 を実行できるように、デモのユーザーとはわざと違えています。下の A1〜A3 は同じことを一つずつ行います。

チェックアウトからならイメージはローカルでビルドされます（`jira-wiki:dev`）。展開した `/deploy` の一式（チェックアウトなし）からなら、代わりに公開されたイメージを取得します: `APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh`。

**A1. スクリプト一つですべて起動する**

```bash
bash scripts/dev-up.sh
```

これはまだないファイルだけを作り、スタック全体をビルドして起動します（`dev` のプロファイル（Mailpit）と `docker/dev-host-ports.yml`（ホストの道具から届くよう Postgres を `localhost:55432`、RustFS を `localhost:9000` に公開）も含みます）:

- `secrets/pg_password` — 開発専用のデータベースのパスワード（`dev`）
- `.env.production` — `.env.example` から作り、コンテナ内のホスト名（`postgres:5432`、`rustfs:9000`、`mailpit:1025`）と `APP_IMAGE`（ローカルでビルドするなら `jira-wiki:dev`、`APP_IMAGE` で渡されたイメージはビルドせず取得）を足します

**A2. ヘルシーになるまで待ち、アプリを開く**

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev ps
curl -fsS http://127.0.0.1:4000/api/health
```

`app` が `(healthy)` になっているはずです。<http://localhost:4000>（直接、ループバックのみ）か <http://localhost>（Caddy 経由）を開きます。Mailpit の受信箱は <http://localhost:11125> で、ローカルのサインインのコードはそこに届きます。

**A3. サンプル（デモ）のデータを入れる**

新しいスタックは空のデータベース（ワークスペースもユーザーもなく、マイグレーションも自動では適用されません）で始まります。ホストからデモのデータを入れます。自由に壊してよい架空のワークスペースが作られます:

- ワークスペース `MASS`（slug `mass`）で四つのプロジェクト: `LK`（LifeKarte）、`ALT`（Altair / AltairPOS）、`FOM`（Fomalhaut）、`KIKU`（Kikuchat）。48 の課題で、豊富な説明・コメント・リアクション、チェックリスト、作業ログ、課題のリンクがあり、それぞれに**アクティブ**なスプリントと計画中・完了のスプリント、「MASS weekly」の会議があります
- Wiki スペース `HANDBOOK`（MASS ハンドブック）で、ページのツリー、制限されたページ、バックリンク、スター、ページコメント、課題への参照があります
- 四人のユーザー: `owner@example.test`（ワークスペースのオーナー）、`member@example.test`、`viewer@example.test`（普通のメンバーで、「viewer」は名前だけです）、`admin@example.test`（システム管理者でワークスペースには属しません。他の人と同じくメールのコードでサインインし、サインイン後に `/admin` に入ります）

```bash
pnpm install   # 新しいチェックアウトで一度だけ
pnpm migrate   # db/migrations を Compose のデータベースに適用する
pnpm seed      # 上の豊富なデモデータを、システム管理者も含めて入れる
```

`pnpm seed` は **demo** のプロファイルを入れます。e2e のスペックはより小さなフィクスチャを前提に書かれているので、`pnpm e2e` の前には新しいデータベースで `pnpm seed:base` を使ってください（e2e の準備はデモのプロファイルのデータベースを受け付けません）。`SEED_PROFILE=base|demo` か `--profile=` で CLI の既定を変えられます。

システム管理者は `pnpm cli promote-admin --email <email>` / `pnpm cli demote-admin --email <email>` でも外から作ったり消したりできます（どちらも何度実行しても同じ結果です）。

```
```

これはパート A が Postgres を `localhost:55432` に公開し、それが `lib/env.ts` の既定の `DATABASE_URL` でもあるので動きます。env を編集する必要はありません。シードは**何度実行しても同じ結果**で、既にあるデモの行は残るので、新しいコードを引いたあとにまた実行しても安全です（きれいなデモに戻すには先に `down -v`、A4 を見てください。デモのインスタンスなら A6 の `pnpm demo:reset` も使えます）。

<http://localhost:4000/login> で `owner@example.test` としてサインインし、6 桁のコードを <http://localhost:11125> の Mailpit で読みます。

> **本番のデータベースに `pnpm seed` を決して実行しないでください。** 既知のデモユーザー（`example.test` のアドレス）が作られます。本番の最初のワークスペースは代わりに B6 の CLI で作ります。シードのスクリプトはわざとアプリのイメージに入れておらず、開発者のホストでだけ動きます。

**A4. 停止、再起動、リセット**

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # コンテナを止める。データのボリュームは残る
$COMPOSE up -d         # また起動する（チェックアウトなら -f docker/docker-compose.build.yml --build を足してコードの変更から作り直す）
$COMPOSE down -v       # 警告: ローカルのデータベースと添付ファイルを消す
```

`down -v` のあとに `dev-up.sh` に作り直させたいなら、`secrets/pg_password` と `.env.production` も消して、A1（デモデータなら A3）をまた実行してください。

**A5. 別の方法: アプリをホストで、サービスを Docker で**

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev up -d postgres rustfs mailpit
pnpm dev               # http://localhost:4000、コードの変更はすぐ反映
```

デバッグに便利です: `$COMPOSE logs -f app`（スタックのモード）か、ホストのモードならそのターミナル。

**A6. デモモード（社内デモ専用）**

デモモードはローカルのスタックをクリックで回れるデモに変えます。ログインページで役割を選ぶと、メールと 6 桁のコードが埋められ、ボタンを押すだけで済みます。A3 のデモデータが必要です。

```bash
echo 'DEMO_MODE=1' >> .env.production
$COMPOSE up -d app     # 新しい設定で app のコンテナを作り直す
```

`DEMO_MODE=1` のとき:

- ランディングページの先頭が **サインインしてデモを試す** になります。
- ログインページのメールのフォームの上に三つのボタンが出ます。黄色い **デモモード** の帯は、ログインページとコードのページの上にだけ出ます。
- 役割を選ぶとそのメールが入ります。**続ける** でいつもどおりコードを頼み、三つのデモのアカウントでは応答がコードも運び、コードのページがそれを入れます。**サインイン** を押します。他のアカウントには普通のメールのフォームがそのまま使えます。

| ボタン | アカウント | 入る先 |
| ---- | ---- | ---- |
| システム管理者 | `admin@example.test` | `/admin` |
| プロジェクト管理者 | `owner@example.test` | `/w` |
| プロジェクトメンバー | `member@example.test` | `/w` |

「プロジェクト管理者」はワークスペースのオーナーで、すべてのプロジェクトのリードです。「プロジェクトメンバー」は普通のワークスペースのメンバーです。`viewer@example.test` はデータには残りますがボタンはありません。

> **警告: 本物や公開の配備で `DEMO_MODE` を決して有効にしないでください。** オンの間は、ログインのエンドポイントに届く誰でも、メールボックスを使わずにこの三つのアカウントでサインインでき、サインインのレート制限も外れます。それ以外は守られません: 訪問者はみなひとつのワークスペースを共有するので、互いの編集が見え、人を招待したり API トークンを作ったりアカウントを変えたりできます。やめるときは行を消して `$COMPOSE up -d app` をまた実行します。

デモのユーザーが 2FA を有効にしてもコードは埋められますが、サインインは認証アプリのコードを尋ね、デモはそれを埋められません。**デモのリセット。** 全員がひとつのワークスペースを共有するので、定期的に戻してください。`pnpm seed` だけでは足りない行を足すだけで編集は戻せず、`pnpm demo:reset` なら戻せます。`pnpm seed` と同じく、チェックアウトのホストで実行します（同じ既定のデータベース `localhost:55432/app`、または `DATABASE_URL` を設定）:

```bash
DEMO_MODE=1 pnpm demo:reset
```

これはアプリの `public` スキーマのすべての表を一つのトランザクションで空にしてから、またシードします。デモは A3 の状態に戻ります。デモのワークスペースだけを空にしても足りません: ユーザー、セッション、サインインのコード、設定は残り、訪問者もそれらを変えるからです（デモのユーザーの名前変更、2FA、招待されたユーザー、増えたワークスペース）。全員がサインアウトされます。触らないもの: オブジェクトストレージ（RustFS）にアップロードされたファイルと pg-boss のジョブのキュー。安全のため、自分の環境で `DEMO_MODE=1` が設定されていて、データベースがシード済みのデモらしく見える（デモのワークスペースか四つのデモのアカウントの一つがある、またはユーザーが全くいない）ときだけ実行します。消そうとしているホストとデータベースをログに出し、認証情報は決して出しません。誰もデモを使っていないときに行ってください: 1 秒ほど表は空になります。

毎晩の cron でのリセットの例（03:00）:

```cron
0 3 * * * cd /srv/agile && DEMO_MODE=1 pnpm demo:reset >> /var/log/demo-reset.log 2>&1
```

03:00 が何を指すかはホストのタイムゾーン次第です（`date` で確認し、cron が対応していれば `CRON_TZ=` を設定）。**前回の実行から訪問者が変えたものはその時すべて失われる**ので、デモを使う人に伝えてください。シードはわざとアプリのイメージに入れていないので、リセットはアプリ内のジョブではありません。

デモモードの e2e のスペックを走らせるには、アプリを `DEMO_MODE=1` で起動し、`E2E_DEMO_MODE=1 pnpm e2e e2e/demo-mode.spec.ts` を実行します。その変数がなければ、スペックは普通のスタックに帯も役割のボタンも出ないことを確かめます。

## パート B: サーバーへの配備

Docker Engine と Compose v2 のある Linux のホスト、`A` レコードがホストを指すドメイン、80/443 の空きポートが必要です。追加で二つの DNS 名が要ります: アプリのドメインそのもの（例: `example.com`）と、添付ファイル用の `files.example.com` です。Caddy が両方の TLS を終端して転送します（`docker/Caddyfile` を参照。`files.` のパスは変えずに転送しないと S3 の署名が壊れます）。

### B1. 配備のファイルを手に入れる

公開されたイメージを取得し、同梱の配備用の一式（Compose のファイル、`Caddyfile`、`.env.example`、運用のスクリプト）を展開します。サーバーにこのリポジトリのチェックアウトは不要です（`<release-tag>` は配備する固定のリリースのタグに置き換えてください）:

```bash
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:<release-tag>
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:<release-tag> cp -rp /deploy/. /out/
```

### B2. 二つの秘密のファイルを作る

```bash
cp .env.example .env.production
mkdir -p secrets
printf '%s\n' "$(openssl rand -hex 32)" > secrets/pg_password
chmod 600 .env.production secrets/pg_password
```

`secrets/pg_password` は Postgres のパスワードで、Docker の秘密として `postgres` のコンテナにマウントされます。適用されるのはデータベースのボリュームを最初に作るときだけで、あとでファイルを変えてもデータベースのユーザーのパスワードは**変わりません**（トラブルシューティングを参照）。

### B3. `.env.production` を埋める

ファイルを編集して、少なくとも次の値を変え（完全な一覧は [`env.md`](env.md)、各々の秘密は `openssl rand -hex 32` で作ります）:

| 変数 | 本番の値の例 |
| ---- | ---- |
| `APP_IMAGE` | `ghcr.io/sar-dev/agile:v0.0.3` — 不変のリリースのタグで、決して `:latest` にしない |
| `DATABASE_URL` | `postgres://postgres:<pg_password>@postgres:5432/app` — `secrets/pg_password` と同じパスワード |
| `APP_URL` | `https://example.com` |
| `DOMAIN` | `example.com`（`.env.example` にはなく、Caddy が読む） |
| `AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY` | 新しいランダムな秘密（あとで変えるとコード/TOTP/AI のキーが無効になる） |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | 本物のメールの提供元。`SMTP_FROM` は自分が管理するドメイン |
| `RUSTFS_ENDPOINT` | `http://rustfs:9000`（サーバー側、Compose の中） |
| `RUSTFS_PUBLIC_ENDPOINT` | `https://files.example.com`（ブラウザから見える、アップロード URL 用） |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | 強い認証情報（`rustfs` のサービスが同じ値を読みます） |
| `DIAGRAMS_URL` | `https://diagrams.example.com`（draw.io。配備には必須） |

`APP_NAME`、`APP_TAGLINE`、`APP_LOGO_URL`、`APP_PRIMARY_COLOR` の行は任意で、今は空でも構いません。使い方は下の[ブランディング](#branding-make-it-your-own)にあります。

`NODE_ENV=production` を設定し、`TRUST_PROXY` の行はそのままにしてください: Caddy が唯一の入口で `X-Forwarded-For` を上書きするので、Compose は app のコンテナに `TRUST_PROXY=1` を強制します。

### B4. コマンドの接頭辞を決め、イメージを取得（またはビルド）する

これからの手順はすべて同じ接頭辞を使います。配備のフォルダーで実行し、新しいシェルごとに定義し直してください:

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"
```

イメージは B1 で取得済みです。`APP_IMAGE` を変えたらまた取得してください:

```bash
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
```

### B5. データのサービスを起動し、マイグレーションする

```bash
$COMPOSE up -d postgres rustfs
$COMPOSE ps                       # postgres が (healthy) になるはず
$COMPOSE run --rm app node migrate.js
```

マイグレーションが別の一度きりのコンテナなのはわざとです: アプリは起動時に自分でマイグレーションしないので、悪いマイグレーションが動いているサーバーを壊すことはありません。

### B6. 最初のワークスペースとオーナーを作る

```bash
$COMPOSE run --rm app node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
```

システム管理者ができたあとは、同じ作成を UI の `/admin/workspaces`（**新しいワークスペース**）からもできます。最初のワークスペースと管理者には CLI が入口として残ります。

### B7.（推奨）そのオーナーをシステム管理者にする

システム管理者はワークスペースのメンバーシップなしで `/admin` に入れます。管理者には 2FA の登録は任意です: ここで先に登録する、飛ばしてメールのコードだけでサインインする、あとでアカウント → セキュリティで有効にする、のいずれかです。登録すると、サインインのたびに TOTP かリカバリーコードの手順も必要になります:

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com
```

表示された認証アプリの URI/秘密と一度きりのリカバリーコードは、安全な経路で管理者に渡してください。

### B8. アプリを起動する

```bash
$COMPOSE up -d app worker caddy
$COMPOSE ps                       # app (healthy)、worker と caddy も動いている
```

### B9. 確認する

```bash
curl -fsS http://127.0.0.1:4000/api/health     # アプリへ直接（ループバック）
curl -I https://example.com                    # Caddy/TLS を通して
```

そのあと `https://example.com` を開き、B6 のオーナーに届くメールのコードでサインインして、スモークテストをします: 課題を作り、ファイルを添付します。両方の DNS 名がホストを指し、80 番に届けば Caddy は証明書を自動で取ります。それまでは、ループバックの確認は通っても HTTPS の確認は失敗します。

## 最初の起動のあと

スタックが動いているだけでは終わりではありません。空のインストールは、最初のサインインが通るまで誰も使えません。このアプリは招待制です: 「アカウントを作成」はどこにもありません（わざとです）。

**ローカルのデモのスタック（パート A、A3 のあと）**

1. <http://localhost:4000> を開き **サインイン** を選びます。
2. `owner@example.test` を入れて、6 桁のコードを <http://localhost:11125> の Mailpit で読んで入れます。`MASS` のワークスペースに入ります。
3. 見て回りましょう: **プロジェクト** に `LK`、`ALT`、`FOM`、`KIKU`（それぞれにボード、バックログ、アクティブなスプリント、レポート）、**Wiki** に `HANDBOOK` のスペース（MASS ハンドブック）、**会議** に「MASS weekly」があります。
4. 自由にスモークテストを: 捨ててよいデータです。**+ 作成**（または `C`）で課題を作り、コメントを付け、ファイルを添付し、Wiki のページを編集して公開してみてください。いつでも A4（`down -v`、そのあと A1 と A3）で全部戻せます。
5. 他の役割を試すには、サインアウト（アバターのメニュー）して `member@example.test` や `viewer@example.test` でサインインし、同じく Mailpit からコードを取ります。

**本番（パート B、B9 のあと）**

1. `https://<domain>` を開き **サインイン** を選びます。B6 のオーナーのメールを入れます。6 桁のコードがメールで届きます（10 分有効、5 回まで。待ち時間のあとに **再送**）。SMTP の設定もここで端から端まで確かめられます。コードが届かなければ `$COMPOSE run --rm app node cli.js test-email --to you@example.com` を実行し、迷惑メールと認証情報を確かめてください（トラブルシューティング）。
2. コードを入れます。B7 で 2FA を先に登録していれば、次の手順で認証アプリの 6 桁のコード（かリカバリーコード）を尋ねます。先に B7 の秘密を認証アプリに入れてください。`/admin` が開くことを確かめます。
3. B6 で作った空のワークスペースに入ります。ホーム/プロジェクトの空の状態（**最初のプロジェクトを作成**）から最初のプロジェクトを作ります。名前と、`DEMO` のような短いキーです。
4. チームを招待します: **設定 → メンバー**（オーナーのみ）が招待のメールを送ります。各自がリンクを開き、メールを確かめ、名前を決めて受け入れます。CLI の手順は誰にも要りません。すでにアカウントがある人は先にサインインしてからリンクを開きます。
5. 動く部分をスモークテストします: 課題を作り（上部バーの **+ 作成** か `C`）、コメントし、ファイルを添付し（RustFS と `files.<domain>` の署名付き URL を試すことになります）、Wiki のページを公開します。
6. 任意: 自分の製品の名前・ロゴ・色で見た目を変えられます。[ブランディング](#branding-make-it-your-own)を参照。プロジェクトのアイコンは何も要りません: オーナーかプロジェクトのリードが **プロジェクト設定 → アイコン** で選びます。
7. 任意ですがおすすめのオーナーの設定: **アカウント → プロフィール** で言語（English/日本語）、**アカウント → セキュリティ** でオーナーのアカウントの 2FA、AI の機能を使うなら **設定 → AI**（AI のサーバーは自分で用意します。`runbook.md` を参照）。
8. 本物のユーザーを招く前に鍵を守ってください: `.env.production` と `secrets/pg_password` を、安全なオフラインの場所にバックアップします。`TOTP_ENC_KEY` を失うと保存した 2FA の秘密が使えなくなり、`AI_ENC_KEY` を失うと保存した AI のキーが読めなくなり、Postgres のパスワードを変えるとボリュームと合わなくなります。今すぐ最初のバックアップを取り（`scripts/backup.sh` と `scripts/backup-rustfs.sh`、両方をホストの外へコピー）、下の運用の表のように定期実行してください。

## ブランディング: 自分のものにする

<a id="branding-make-it-your-own"></a>

配備は、私たちの代わりにあなたの製品の名前・ロゴ・色・キャッチコピーをまとえます。設定は公開されたイメージが `.env.production` から実行時に読むので、作り直しもフォークも要らず、同じ四つの変数がローカルのスタックとサーバーの両方で効きます。サインインする全員が、ランディングページ、サインインの画面、ブラウザのタブ、インストールしたアプリでそれを見ます。設定しない変数は同梱の既定値のままなので、ひとつ設定するまで既存の配備の見た目は変わりません。

| 変数 | 変えるもの | 規則 | 未設定のときの既定 |
| ---- | ---- | ---- | ---- |
| `APP_NAME` | ナビバー、サインインのカード、タブのタイトル、インストールしたアプリの名前（すべての言語で） | 1〜40 文字、制御文字なし | `Agile` |
| `APP_TAGLINE` | タブのタイトルの後ろとインストールしたアプリの説明 | 120 文字まで | 同梱の文字列 |
| `APP_LOGO_URL` | ナビバーとサインインのカードに 24 px で出るロゴ | このサイトのパス、または `APP_URL`/ファイルのオリジンの URL | `/logo.svg` |
| `APP_PRIMARY_COLOR` | ボタン、リンク、フォーカスの輪、ブラウザのテーマの色 | `#rrggbb` のみ。ボタンの白い文字が読める濃さ | `#0f766e` |

**手順**（配備のフォルダーで、B4 の `$COMPOSE` の接頭辞を使います）:

1. `.env.production` で、例えば `APP_NAME=Acme Work` を設定し、任意で `APP_TAGLINE` と `APP_PRIMARY_COLOR=#2563eb` も。
2. ロゴを `.env.production` の隣の `./branding/logo.svg` に置き、`APP_LOGO_URL=/branding/logo.svg` を設定します。PNG も SVG も動きます。24 px でも読める図にしてください。先にフォルダーを作ってください（`mkdir -p branding`）。ないと Docker が root の所有で作ります。
3. app のサービスを作り直します: `$COMPOSE up -d app`。Postgres とワーカーはそのままです。
4. 一度強制再読み込みを。ブラウザか、インストールしたアプリのサービスワーカーが古い名前とロゴを持っているかもしれません。

```bash
mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg
$COMPOSE up -d app
```

知っておくこと:

- **ロゴは確かめられます。** ロゴはこのサイトのパス（`/branding/logo.svg` など）か、`APP_URL` か `files.` のオリジンの完全な URL でなければなりません。それ以外は無視され、既定のロゴが出ます。バインドマウントのないホスト（Vercel など、[`vercel.md`](vercel.md) を参照）では、画像をどちらかのオリジンに置き、`APP_LOGO_URL` をそこへ向けてください。
- **名前は固有名詞です。** 翻訳しないので、英語のユーザーも日本語のユーザーも同じ名前を見ます。
- **メールの送信元** は別です: `SMTP_FROM` に表示名を入れてください（例: `Acme Work <no-reply@acme.example>`）。
- **ブランドにならないもの:** ファビコンとインストールしたアプリのアイコンのファイルは既定のままです。ワークスペースごとのブランディングはありません。ランディングページとワークスペースの選択画面はインスタンス全体のものだからです。
- **プロジェクトのアイコン** は同じ考えのメンバー側です: ワークスペースのオーナーかプロジェクトのリードが、**プロジェクト設定 → アイコン** で用意されたアイコンを選ぶか、256 KB までの PNG・JPG・WebP をアップロードします。他の添付と同じく RustFS に保存されるので、`scripts/backup-rustfs.sh` に含まれます。

## 運用

すべてのコマンドはパート B の `$COMPOSE` の接頭辞を使います（パート A は A4 のもの）。

| 作業 | コマンド |
| ---- | ---- |
| 状態 / ヘルス | `$COMPOSE ps` · `curl -fsS https://<domain>/api/health` |
| ログ | `$COMPOSE logs -f app worker caddy`（サービス名を足すと絞れる） |
| ひとつのサービスを再起動 | `$COMPOSE restart app` |
| すべて止める | `$COMPOSE down`（ボリュームとデータは残る） |
| 更新 | `scripts/backup.sh`、新しいタグを取得、`APP_IMAGE` を設定、`$COMPOSE run --rm app node migrate.js`、そのあと `$COMPOSE up -d app worker` |
| ロールバック | `APP_IMAGE` を戻し、`$COMPOSE up -d app worker`（破壊的なマイグレーションのときだけデータベースの復元も。`runbook.md` を参照） |
| バックアップ | `scripts/backup.sh`（Postgres）と `scripts/backup-rustfs.sh`（添付ファイル）。両方をホストの外へコピー。`runbook.md` を参照 |
| テストメールを送る | `$COMPOSE run --rm app node cli.js test-email --to you@example.com` |
| ブランディングを変える | `APP_NAME` / `APP_TAGLINE` / `APP_LOGO_URL` / `APP_PRIMARY_COLOR` の行を編集し、`$COMPOSE up -d app`（マイグレーションなし） |

本番のホストで `docker compose down -v` を決して実行しないでください: `-v` はデータベースと添付ファイルのボリュームを消します。

## トラブルシューティング

| 症状 | 考えられる原因と直し方 |
| ---- | ---- |
| アプリがすぐ終了し、ログに `localhost:55432` への接続とある | `.env.production` がないか、`DATABASE_URL` がホストの開発用の値のままです。コンテナは `@postgres:5432` を使う必要があり（B3）、どのコマンドにも `--env-file .env.production` が要ります（規則 2）。 |
| `postgres` が unhealthy、パスワード認証に失敗 | ボリュームを作ったあとに `secrets/pg_password` を変えた。Postgres は最初の初期化でしか読まないので、元の値に戻すか、（データを失ってよいなら）`down -v` で作り直す。 |
| `image "…" not found` / pull access denied | `APP_IMAGE` が未設定か、取得/ビルドの手順（B4）を飛ばした。`grep '^APP_IMAGE=' .env.production` で確かめる。 |
| `port is already allocated`（80/443/4000） | 別のスタックやサービスがそのポートを使っている。Compose のプロジェクト名 `jira-wiki` は compose ファイルに固定されているので、`name:` を変えない限り二つの配備フォルダーを同じホストで並行には動かせない。先に他のスタックを止める。 |
| HTTPS の証明書のエラー / サイトに届かない | `<domain>` **と** `files.<domain>` の DNS がホストを指し、Caddy の ACME のチャレンジのために 80 番に届く必要がある。`.env.production` の `DOMAIN` は `APP_URL` と一致させる。 |
| 添付ファイルで 403 | `RUSTFS_PUBLIC_ENDPOINT` が `https://files.<domain>` でないか、`files.` の DNS レコードがない。Caddyfile を `handle_path` で「直そう」としないこと: パスを削ると S3 の署名が壊れる。 |
| ログインのメールが届かない | `.env.production` の `SMTP_*` が違う。`cli.js test-email` で送ってみる（上の表）。開発なら Mailpit（`http://localhost:11125`）でコードを読む手もある。 |
| 更新のあとにワーカーやメールが止まる | `worker` のサービスを作り直していない。`APP_IMAGE` を変えたら必ず `up -d app worker` を一緒に。 |
| 更新のあとも古いアプリが見える | インストールしたアプリのサービスワーカーが次の訪問まで前の版をキャッシュしている。`runbook.md` の「Installable app (PWA)」を参照。 |
| ロゴが出ない、名前や色が変わらない | app を作り直し（`$COMPOSE up -d app`）、強制再読み込みする。ロゴは `.env.production` の隣の `./branding` にあるか、`APP_LOGO_URL` が `/branding/` で始まる（または `APP_URL`/ファイルのオリジンの URL）か、色が `#rrggbb` かを確かめる。[ブランディング](#branding-make-it-your-own)を参照。 |

## あわせて読む

- [`env.md`](env.md) — すべての変数、既定値、どれが秘密か（ブランディングの変数も）
- [`runbook.md`](runbook.md) — リリース、ロールバックの方針、バックアップ/復元の詳細、PWA の確認、Jira/Confluence の移行
- [`glossary.md`](glossary.md) — 聞き慣れない言葉（TLS、リバースプロキシ、秘密）
- `README.md` — ホスト側の開発、デモデータ、スクリーンショット、e2e のテスト
