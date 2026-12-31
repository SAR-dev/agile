---
source: cloudflare.md
source_hash: efa75aac00c9658a4d308aed87d57a361bd2e1d4224316d7b8a3085f415dc5a1
---

# Cloudflare Tunnel で Agile を公開する

このガイドでは、サーバーのポート 80 や 443 を開けずに、セルフホストの Docker スタックを HTTPS でインターネットに公開する手順を説明します。`cloudflared` が Cloudflare へ外向きに接続し、Cloudflare が 3 つのホスト名をサーバー上のループバックサービスへ振り分けます:

| ホスト名 | 転送先 | 用途 |
| --- | --- | --- |
| `agile.<DOMAIN>` | `127.0.0.1:4000` | アプリ（ページ、API、ログイン） |
| `files.<DOMAIN>` | `127.0.0.1:9000` | RustFS の添付ファイルのアップロード／ダウンロード |
| `diagrams.<DOMAIN>` | `127.0.0.1:8081` | セルフホストの draw.io エディター |

Cloudflare が HTTPS を終端して証明書を配信します。Compose スタックには Caddy やその他のリバースプロキシはありません。まず [`docker.md`](docker.md) のパート B／[本番スタック](#1-prerequisites) から始めてください。このガイドではトンネルと、アプリが公開ホストを使うための環境値のみを扱います。デイ 2 のアプリ運用、バックアップ、リリースについては [`runbook.md`](runbook.md) を、すべての変数については [`env.md`](../env.md) を参照してください。

**このガイドの内容:** 前提条件、トンネルの設定、アプリの設定、検証、デイ 2 の運用、トラブルシューティング、および現在のサーバー構成のスナップショット。

## 1. 前提条件

- Cloudflare で管理され、DNS も Cloudflare で扱われているドメイン（以下の `<DOMAIN>`）。
- `scripts/stack.sh prod up` で本番スタックが実行中であること（アプリ、worker、Postgres、RustFS、および `mailpit` と `diagrams` プロファイル）。アプリは `127.0.0.1:4000`、RustFS は `127.0.0.1:9000`、draw.io は `127.0.0.1:8081` で待ち受けます。
- `cloudflared` とその systemd サービスをインストールするためのサーバーへの root アクセス。

## 2. cloudflared のインストールとログイン

Ubuntu/Debian の場合（最新リリースは [cloudflared のリリースページ](https://github.com/cloudflare/cloudflared/releases)からダウンロードします）:

```bash
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb
dpkg -i /tmp/cloudflared.deb
cloudflared --version

cloudflared tunnel login
```

`cloudflared tunnel login` はブラウザーで開く URL を表示し、このサーバーをあなたの Cloudflare アカウントに承認させて `/root/.cloudflared/cert.pem` を書き出します。このファイルは秘密に保管してください。ブラウザーでのログインの代わりに、*Cloudflare Tunnel: Edit* と *DNS: Edit* の権限を持つ API トークンを、対話型でないセットアップで使うこともできます。

アカウントに不要になったトンネルが残っている場合は、新規作成前に一覧表示して削除してください:

```bash
cloudflared tunnel list
cloudflared tunnel delete <name>     # add -f to delete an active tunnel
```

## 3. トンネルと DNS レコードの作成

```bash
cloudflared tunnel create agile
```

これにより `/root/.cloudflared/` に認証情報の JSON ファイルが作成され、トンネル ID が表示されます。次に、プロキシ対象の CNAME レコードを 3 つ作成します:

```bash
cloudflared tunnel route dns agile agile.<DOMAIN>
cloudflared tunnel route dns agile files.<DOMAIN>
cloudflared tunnel route dns agile diagrams.<DOMAIN>
```

ホスト名にすでに DNS レコードが存在する場合、各 `route dns` コマンドは失敗します。先に Cloudflare で古いレコードを削除または更新してください。

## 4. ingress の設定とサービスの起動

`/root/.cloudflared/config.yml` を作成します（`tunnel create` で表示されたトンネル ID と認証情報ファイルに置き換えてください）:

```yaml
tunnel: <TUNNEL_ID>
credentials-file: /root/.cloudflared/<TUNNEL_ID>.json

ingress:
  - hostname: agile.<DOMAIN>
    service: http://127.0.0.1:4000
  - hostname: files.<DOMAIN>
    service: http://127.0.0.1:9000
  - hostname: diagrams.<DOMAIN>
    service: http://127.0.0.1:8081
  - service: http_status:404
```

パスと `Host` ヘッダーは変更されずに転送されます。これは `files.<DOMAIN>` で必須です。S3 の presigned URL は正確なホストとパスに署名するため、パスを書き換えると署名が無効になり、アップロード／ダウンロードが 403 で失敗します。

systemd サービスをインストールします:

```bash
cloudflared service install
systemctl enable --now cloudflared
systemctl status cloudflared
cloudflared tunnel info agile
```

`cloudflared service install` は設定を `/etc/cloudflared/config.yml` にコピーし、systemd ユニットはそのコピーを使って実行されます。ingress ルールを変更したら、`/etc/cloudflared/config.yml` を更新する（または `cloudflared service install` を再実行する）うえで `systemctl restart cloudflared` を実行してください。ホスト名が応答するようになるには、`tunnel info agile` に接続済みのコネクターが表示されている必要があります。

## 5. アプリを公開ホストに向ける

`.env.production` に次を設定します（[`env.md`](../env.md) を参照）:

```dotenv
APP_URL=https://agile.<DOMAIN>
RUSTFS_PUBLIC_ENDPOINT=https://files.<DOMAIN>
DIAGRAMS_URL=https://diagrams.<DOMAIN>
TRUST_PROXY=1
```

- `APP_URL` はブラウザーのオリジンと完全に一致させる必要があります。サインインコード、マジックリンク、招待リンク、および認証のオリジンガードがすべてこれを使います。
- `RUSTFS_PUBLIC_ENDPOINT` は presigned URL に埋め込まれるホストです。アプリの CSP は `img-src`、`media-src`、`connect-src` に対してこのホストを許可します。
- `DIAGRAMS_URL` は図表の編集を有効にし、`frame-src` でまさにそのオリジンだけを許可します。本番環境では HTTPS である必要があります。
- ここで `TRUST_PROXY=1` が安全なのは、Cloudflare のエッジがトンネルへ転送する前に `X-Forwarded-For` を上書きするためです。ポート 4000 もクライアントへ直接公開する場合は、代わりに `TRUST_PROXY=0` のままにしてください。

新しい値を反映させるため、アプリと worker を再作成します:

```bash
COMPOSE="docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml --profile dev --profile diagrams"
$COMPOSE up -d --force-recreate app worker
```

## 6. 検証

```bash
curl -fsS https://agile.<DOMAIN>/api/health
curl -fsS https://files.<DOMAIN>/minio/health/live
curl -sI https://agile.<DOMAIN>/ | grep -i '^content-security-policy:'
curl -sI https://diagrams.<DOMAIN>/ | head -1
```

ヘルスチェックでは `database`、`migrations`、`storage` が `true` と報告される必要があります。CSP には `https://files.<DOMAIN>` と `frame-src 'self' https://diagrams.<DOMAIN>` が含まれている必要があります。そのうえで `https://agile.<DOMAIN>/login` を開き、メールで送られたコードでサインインし、添付ファイル付きのチケットを作成し、Wiki ページに図表を挿入してください。

覚えておくべき Cloudflare の設定:

- トンネルの CNAME は**プロキシ対象（オレンジクラウド）**にする必要があります。`cloudflared tunnel route dns` がこれを設定します。
- `files.<DOMAIN>` では、パス・ヘッダー・HTML を書き換える機能（Auto Minify、Rocket Loader、パス変換）を有効にしないでください。
- サインインページの前に追加のゲートを設けたい場合は、アプリ自身のログインに加えて Zero Trust Access ルールを追加できます。

## 7. デイ 2 の運用

```bash
systemctl status cloudflared
systemctl restart cloudflared
journalctl -u cloudflared -f
cloudflared tunnel info agile
```

Docker スタック（起動／停止、ログ、マイグレーション、バックアップ、アップグレード）については、[`docker.md`](docker.md) と [`runbook.md`](runbook.md) のコマンドを使ってください。データベースと RustFS のバックアップと一緒に、`.env.production`、`/root/.cloudflared/config.yml`、および認証情報ファイルもバックアップしてください。

## トラブルシューティング

| 症状 | 考えられる原因／対処 |
| --- | --- |
| ホスト名が 502 を返す、またはまったく読み込まれない | `cloudflared` が接続されていない（`cloudflared tunnel info agile`）、またはローカルのサービスが停止している（`$COMPOSE ps`）。`journalctl -u cloudflared -f` を確認してください。 |
| ログインで "Invalid origin" と表示される | `APP_URL` がブラウザーの URL（スキーム、ホスト、末尾のスラッシュ）と完全に一致していない、または `.env.production` の編集後にアプリを再作成していない。 |
| マジックリンク／招待リンクが `localhost` を指す | `APP_URL` にプレースホルダーが残っているため。更新して `$COMPOSE up -d --force-recreate app worker` を実行してください。 |
| 添付ファイルのアップロード／ダウンロードが 403 を返す | `RUSTFS_PUBLIC_ENDPOINT` が誤っている、または Cloudflare の機能が `files.<DOMAIN>` でパスや `Host` ヘッダーを書き換えている。presigned 署名には両方が含まれます。 |
| 図表エディターが空白になる／開かない | `diagrams` プロファイルを起動し、`https://diagrams.<DOMAIN>` へ直接アクセスして確認し、`DIAGRAMS_URL` がそのオリジンと完全に一致していることを確認してください。 |
| レート制限が全員を同じ IP として扱う | トンネル経由だけが入口なのに `TRUST_PROXY` が `0` になっている。`TRUST_PROXY=1` に設定して `app` を再作成してください。 |

## スナップショット: 現在のサーバー構成

> **スナップショットであり、リアルタイムの確認ではありません**（2026-12-24）。上記のコマンドで再確認してください。

- `jhor.express` 上のトンネル `agile`: `agile.jhor.express`、`files.jhor.express`、`diagrams.jhor.express` が `cloudflared.service` として実行中。
- `.env.production` には `APP_URL=https://agile.jhor.express`、`RUSTFS_PUBLIC_ENDPOINT=https://files.jhor.express`、`DIAGRAMS_URL=https://diagrams.jhor.express`、`TRUST_PROXY=1` が設定されている。
- Mailpit は引き続きループバック（`127.0.0.1:11125`）でサインインコードを受信しています。実際のユーザーを招待する前に `SMTP_*` を実際のプロバイダーに置き換えてください（[`env.md`](../env.md) を参照）。

## 関連項目

- [`docker.md`](docker.md) — Docker スタックと本番インストールの手順
- [`runbook.md`](runbook.md) — リリース、ロールバック、バックアップ、リストア
- [`env.md`](../env.md) — 環境変数の完全なリファレンス
