# Expose Agile with a Cloudflare Tunnel

This guide puts the self-hosted Docker stack online over HTTPS without opening
ports 80 or 443 on your server. `cloudflared` connects outbound to Cloudflare,
which routes three hostnames to loopback services on the server:

| Hostname | Forwards to | Purpose |
| --- | --- | --- |
| `agile.<DOMAIN>` | `127.0.0.1:4000` | The app (pages, API, login) |
| `files.<DOMAIN>` | `127.0.0.1:9000` | RustFS attachment uploads and downloads |
| `diagrams.<DOMAIN>` | `127.0.0.1:8081` | Self-hosted draw.io editor |

Cloudflare terminates HTTPS and serves the certificates; there is no Caddy or
other reverse proxy in the Compose stack. Start with [`docker.md`](docker.md)
Part B / [the production stack](#1-prerequisites) first — this guide covers only
the tunnel and the environment values that make the app use the public hosts.
For day-2 app operations, backups and releases, see [`runbook.md`](runbook.md);
for every variable, see [`env.md`](env.md).

**In this guide:** prerequisites, tunnel setup, app configuration, verification,
day-2 operations, troubleshooting, and a snapshot of the current server setup.

## 1. Prerequisites

- A domain managed in Cloudflare (`<DOMAIN>` below), with DNS handled by Cloudflare.
- The production stack running via `scripts/stack.sh prod up` (app, worker,
  Postgres, RustFS, plus `mailpit` and `diagrams` profiles). The app listens on
  `127.0.0.1:4000`, RustFS on `127.0.0.1:9000`, draw.io on `127.0.0.1:8081`.
- Root access on the server to install `cloudflared` and its systemd service.

## 2. Install cloudflared and log in

On Ubuntu/Debian (download the current release from the
[cloudflared releases page](https://github.com/cloudflare/cloudflared/releases)):

```bash
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb
dpkg -i /tmp/cloudflared.deb
cloudflared --version

cloudflared tunnel login
```

`cloudflared tunnel login` opens a browser URL to authorize this server for your
Cloudflare account and writes `/root/.cloudflared/cert.pem`. Keep that file
secret. Instead of browser login, an API token with *Cloudflare Tunnel: Edit*
and *DNS: Edit* can be used in non-interactive setups.

If the account already has tunnels you no longer need, list and delete them
before creating a new one:

```bash
cloudflared tunnel list
cloudflared tunnel delete <name>     # add -f to delete an active tunnel
```

## 3. Create the tunnel and DNS records

```bash
cloudflared tunnel create agile
```

This writes a credentials JSON file in `/root/.cloudflared/` and prints the
tunnel ID. Then create the three proxied CNAME records:

```bash
cloudflared tunnel route dns agile agile.<DOMAIN>
cloudflared tunnel route dns agile files.<DOMAIN>
cloudflared tunnel route dns agile diagrams.<DOMAIN>
```

Each `route dns` command fails if the hostname already has a DNS record; remove
or update the old record in Cloudflare first.

## 4. Configure ingress and run the service

Create `/root/.cloudflared/config.yml` (replace the tunnel ID and credentials
file with the ones printed by `tunnel create`):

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

The path and `Host` header are forwarded unchanged. That is required on
`files.<DOMAIN>`: S3 presigned URLs sign the exact host and path, so any path
rewriting invalidates the signature and uploads/downloads fail with 403.

Install the systemd service:

```bash
cloudflared service install
systemctl enable --now cloudflared
systemctl status cloudflared
cloudflared tunnel info agile
```

`cloudflared service install` copies the config to `/etc/cloudflared/config.yml`
and the systemd unit runs with that copy. After changing ingress rules, update
`/etc/cloudflared/config.yml` (or rerun `cloudflared service install`) and
`systemctl restart cloudflared`. `tunnel info agile` must show a connected
connector before the hostnames will answer.

## 5. Point the app at the public hosts

Set these in `.env.production` (see [`env.md`](env.md)):

```dotenv
APP_URL=https://agile.<DOMAIN>
RUSTFS_PUBLIC_ENDPOINT=https://files.<DOMAIN>
DIAGRAMS_URL=https://diagrams.<DOMAIN>
TRUST_PROXY=1
```

- `APP_URL` must match the browser's origin exactly. Login codes, magic links,
  invite links and the auth origin guard all use it.
- `RUSTFS_PUBLIC_ENDPOINT` is the host put into presigned URLs; the app's CSP
  allows it for `img-src`, `media-src` and `connect-src`.
- `DIAGRAMS_URL` enables diagram editing and allows exactly that origin in
  `frame-src`. It must be HTTPS in production.
- `TRUST_PROXY=1` is safe here because Cloudflare's edge overwrites
  `X-Forwarded-For` before the tunnel forwards it. If you also expose port 4000
  directly to clients, leave `TRUST_PROXY=0` instead.

Recreate the app and worker so they pick up the new values:

```bash
COMPOSE="docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml --profile dev --profile diagrams"
$COMPOSE up -d --force-recreate app worker
```

## 6. Verify

```bash
curl -fsS https://agile.<DOMAIN>/api/health
curl -fsS https://files.<DOMAIN>/minio/health/live
curl -sI https://agile.<DOMAIN>/ | grep -i '^content-security-policy:'
curl -sI https://diagrams.<DOMAIN>/ | head -1
```

The health check must report `database`, `migrations` and `storage` as `true`.
The CSP must mention `https://files.<DOMAIN>` and
`frame-src 'self' https://diagrams.<DOMAIN>`. Then open
`https://agile.<DOMAIN>/login`, sign in with an emailed code, create an ticket
with an attachment, and insert a diagram on a wiki page.

Cloudflare settings to keep in mind:

- The tunnel CNAMEs must be **proxied** (orange cloud); `cloudflared tunnel route dns` sets this.
- Do not enable features that rewrite paths, headers or HTML on `files.<DOMAIN>` (Auto Minify, Rocket Loader, path transforms).
- Zero Trust Access rules can be added on top of the app's own login if you want an extra gate before the sign-in page.

## 7. Day-2 operations

```bash
systemctl status cloudflared
systemctl restart cloudflared
journalctl -u cloudflared -f
cloudflared tunnel info agile
```

For the Docker stack (start/stop, logs, migrations, backups, upgrades), use the
commands in [`docker.md`](docker.md) and [`runbook.md`](runbook.md). Back up
`.env.production`, `/root/.cloudflared/config.yml` and the credentials file
alongside your database and RustFS backups.

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Hostname returns 502 or never loads | `cloudflared` is not connected (`cloudflared tunnel info agile`), or the local service is down (`$COMPOSE ps`). Check `journalctl -u cloudflared -f`. |
| Login says "Invalid origin" | `APP_URL` does not exactly match the URL in the browser (scheme, host, trailing slash), or app was not recreated after editing `.env.production`. |
| Magic/invite links point to `localhost` | `APP_URL` still has the placeholder; update it and `$COMPOSE up -d --force-recreate app worker`. |
| Attachment upload/download returns 403 | `RUSTFS_PUBLIC_ENDPOINT` is wrong, or a Cloudflare feature rewrote the path or `Host` header on `files.<DOMAIN>`. Presigned signatures cover both. |
| Diagram editor is blank / refuses to open | Start the `diagrams` profile, check `https://diagrams.<DOMAIN>` directly, and confirm `DIAGRAMS_URL` matches that origin exactly. |
| Rate limits treat everyone as one IP | `TRUST_PROXY` is `0` while tunnel traffic is the sole ingress; set `TRUST_PROXY=1` and recreate `app`. |

## Snapshot: current server setup

> **Snapshot, not a live check** (2026-12-24). Re-check with the commands above.

- Tunnel `agile` on `jhor.express`: `agile.jhor.express`,
  `files.jhor.express`, `diagrams.jhor.express`, running as `cloudflared.service`.
- `.env.production` has `APP_URL=https://agile.jhor.express`,
  `RUSTFS_PUBLIC_ENDPOINT=https://files.jhor.express`,
  `DIAGRAMS_URL=https://diagrams.jhor.express`, `TRUST_PROXY=1`.
- Mailpit still catches login codes on loopback (`127.0.0.1:11125`); replace
  `SMTP_*` with a real provider before inviting real users (see [`env.md`](env.md)).

## See also

- [`docker.md`](docker.md) — the Docker stacks and production install steps
- [`runbook.md`](runbook.md) — releases, rollback, backups and restore
- [`env.md`](env.md) — full environment variable reference
