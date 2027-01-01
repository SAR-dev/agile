# 01 — System overview

Agile is a self-hosted, invitation-only workspace that combines issue tracking and a wiki. It is a **Next.js 16 + React 19 + TypeScript** application backed by **PostgreSQL 16**, **S3-compatible object storage (RustFS)** and a **standalone pg-boss worker**. Server Components read, Server Actions write, route handlers cover protocol-level concerns (auth, files, integrations, cron, REST API), and the worker performs asynchronous jobs.

The guiding principle is **one trusted server path for every interaction**: the browser never talks to Postgres or S3 directly with application credentials, and no mutation bypasses session resolution and `assertCan()`.

```mermaid
flowchart TB
    Browser["Browser / PWA<br/>(Server Components, Server Actions, SSE)"]
    Proxy["Operator's HTTPS proxy<br/>TLS termination (not shipped in Compose)"]

    subgraph Compose["Docker Compose stack (ports bound to 127.0.0.1)"]
        App["app :4000<br/>Next.js standalone (node server.js)"]
        Worker["worker<br/>node worker.js (pg-boss)"]
        PG["postgres :16<br/>data · sessions · tsvector · pg-boss queue"]
        S3["rustfs :9000<br/>private S3 attachments"]
        Clam["clamav<br/>upload virus scan"]
        Diagrams["diagrams :8081<br/>self-hosted draw.io (optional profile)"]
        Mail["mailpit :11025 / :11125<br/>local email capture (dev profile)"]
    end

    Browser -- "HTTPS" --> Proxy
    Proxy -- "app host" --> App
    Proxy -- "files.&lt;DOMAIN&gt;<br/>path + Host unchanged<br/>(S3 signatures)" --> S3
    Proxy -- "diagrams.&lt;DOMAIN&gt;" --> Diagrams

    App <-->|"Drizzle / pg"| PG
    Worker <-->|"pg-boss + queries"| PG
    App -- "presigned PUT / signed GET URL" --> S3
    Worker -- "orphan cleanup / video" --> S3
    App -- "POST scan" --> Clam
    App -- "SMTP" --> Mail
    Worker -- "SMTP" --> Mail
```

## Deployment topology

No reverse proxy ships in the Compose stack. Published ports bind to loopback only (`app` `127.0.0.1:4000`, RustFS `9000`, draw.io `8081`); the operator puts an HTTPS proxy in front and forwards three hosts:

| Public host | Target | Why |
| --- | --- | --- |
| `APP_URL` | `127.0.0.1:4000` | The application |
| `files.<DOMAIN>` | `127.0.0.1:9000` | **Path and `Host` header unchanged** so presigned S3 URLs and their signatures remain valid |
| `diagrams.<DOMAIN>` | `127.0.0.1:8081` | Self-hosted draw.io editor when enabled |

`TRUST_PROXY=1` is set **only** when the sole ingress overwrites `X-Forwarded-For`. Named Docker volumes (`pg_data`, `rustfs_data`, `clamav_data`) hold persistent state.

Three Compose stacks share one machine via `scripts/stack.sh <dev|local|prod> <up|logs|ps|down|init>`:

| Stack | App source | Env file | App port | File port | Purpose |
| --- | --- | --- | --- | --- | --- |
| `dev` | `pnpm dev` on host | `.env` | `4000` | `9000` | Development, e2e, tests |
| `local` | local source build | `.env.docker-local` | `4100` | `9100` | Production-like image from local source |
| `prod` | published GHCR image | `.env.production` | `4200` (configurable) | `9200` | Self-hosted deployment |

The base Compose file has no `build:` section: one prebuilt image serves many operators, and configuration comes from runtime environment variables. See [Docker](../docker.md), [Runbook](../runbook.md) and [Environment variables](../env.md).

## The 8-step request lifecycle

Every request — page load, Server Action, route handler or `/api/v1` call — follows the same pipeline.

```mermaid
sequenceDiagram
    autonumber
    actor U as Browser
    participant M as proxy.ts<br/>(Next middleware)
    participant I as i18n/request.ts
    participant S as lib/auth/session.ts
    participant C as lib/permissions/ctx.ts<br/>getCtx()
    participant A as lib/permissions/can.ts<br/>assertCan()
    participant D as lib/** services<br/>+ db/schema/*
    participant L as lib/log-safe.ts

    U->>M: HTTP request (cookie or Bearer token)
    M-->>U: Security headers (CSP, HSTS, nosniff, no-referrer)
    Note over M: Guarded paths without __Host-session<br/>→ 302 /login?next=…
    M->>I: continue
    I->>I: locale = user setting → NEXT_LOCALE<br/>→ Accept-Language → en
    I->>S: resolve session
    S->>S: hash __Host-session, load sessions + users<br/>check deactivated_at & mfa_pending
    S->>C: userId (or API tokenClaims)
    C->>C: Ctx: memberships, projectRoles,<br/>restrictedProjects, systemRole, api scopes
    C->>A: authorize action + resource
    alt denied (invisible resource)
        A-->>U: 404 Not found (or redirect)
    else denied (visible, insufficient role)
        A-->>U: 403 Forbidden / ActionResult error
    else allowed
        A->>D: Zod-validated service call<br/>(transaction for multi-row writes)
        D->>D: activity rows, notifications, revalidatePath
        D-->>U: RSC payload / ActionResult / HTTP response
    end
    Note over D,L: Unexpected failures are logged via<br/>an allowlist — never query values, prompts or secrets
```

1. **Middleware (`proxy.ts`)** sets a static CSP that allows the configured `files.<DOMAIN>` and `diagrams.<DOMAIN>` origins, HSTS, `nosniff`, `Referrer-Policy: no-referrer` and `frame-ancestors 'none'`. Guarded paths (`/w`, `/admin`, `/account`, `/feedback`) without a `__Host-session` cookie redirect to `/login?next=…`.
2. **Locale (`i18n/request.ts`)** resolves from the user's saved language, `NEXT_LOCALE` cookie, `Accept-Language`, then English. URLs carry **no locale prefix**; user-authored content is never translated.
3. **Session (`lib/auth/session.ts`)** reads `__Host-session` (`HttpOnly; Secure; SameSite=Lax`), hashes it before lookup, loads the user and checks `deactivated_at` and `mfa_pending`. A pending 2FA session is allowed through *only* to the 2FA endpoints (see [02 — Identity](02-identity.md)).
4. **Context (`lib/permissions/ctx.ts`, `getCtx()`)** builds a `Ctx` containing active memberships in non-archived workspaces, project roles, the restricted-project set, system role and optional API token scope. Bearer tokens produce a context confined to one workspace and `read`/`write` scopes.
5. **Authorization (`lib/permissions/can.ts`, `assertCan()`)** is the single gate. Tenant queries join to the workspace **from the resource**, never from client input (see [03 — Authorization](03-authorization.md)).
6. **Validation** happens at every boundary: Zod at actions, route handlers and services; TipTap JSON gets structural validation (`lib/editor/validate-content.ts`) plus a plain-text twin column.
7. **Mutations** run multi-row operations in transactions, write activity and notification side effects after the main write, and revalidate affected pages.
8. **Logging (`lib/log-safe.ts`)** allowlists log fields so ticket text, AI prompts, codes and secrets never enter server logs; the worker's Pino logger similarly redacts `email`, `to`, `token`, `code`, `password` and `secret`.

### The read/write contract

```mermaid
flowchart LR
    subgraph Read["Read path"]
        RSC["Server Component<br/>app/w/[ws]/.../page.tsx"] --> Loader["lib/**/view-data.ts<br/>or query helper"]
        Loader --> Scope["workspace-scoped SQL<br/>via Drizzle"]
        Scope --> PG1[("PostgreSQL")]
    end
    subgraph Write["Write path"]
        Form["Client form / board / editor"] --> Action["defineAction()<br/>app/actions/_define.ts"]
        Action --> Z["Zod schema.parse(input)"]
        Z --> RC["requireCtx()"]
        RC --> AZ["authorize(ctx, data)<br/>= assertCan()"]
        AZ --> Run["run(ctx, data)<br/>service transaction"]
        Run --> PG2[("PostgreSQL")]
        Run --> FX["activity · notifications<br/>revalidatePath()"]
    end
```

`defineAction` (`app/actions/_define.ts`) makes `authorize` a **required** argument, so forgetting a permission check is a TypeScript error rather than a review comment. Every unexpected error becomes an `ActionResult` with action name, user and workspace context.

## Layer map

| Layer | Path | Responsibility |
| --- | --- | --- |
| Routing & pages | `app/w/[ws]/...`, `app/account`, `app/admin`, `app/notes`, `app/feedback`, `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | App Router screens, layouts, `loading.tsx` skeletons |
| Mutations | `app/actions/*` (28 files, e.g. `tickets.ts`, `wiki-pages.ts`, `sprints.ts`, `ai.ts`) | `defineAction` wrappers: validate → authorize → call service |
| Protocol handlers | `app/api/*` | Auth, attachments, icons, notifications/SSE, integrations, jobs, `/api/v1`, `/api/mock`, `/api/health` |
| Shell & UI | `components/shell/*`, `components/ui/*`, `components/wiki/editor/*`, `components/tickets/*` | Persistent rail/sidebar/topbar, primitives, shared editor |
| Domain services | `lib/*` (`auth`, `permissions`, `tickets`, `wiki`, `sprints`, `ai`, `search`, `notifications`, `attachments`, `integrations`, `automations`, `feedback`, `notes`, `jobs`, `env`, `log-safe`) | Business rules, transactions, side effects |
| Data | `db/schema/*.ts` (21 files, 91 tables), `db/migrations/*` (58 SQL migrations) | Drizzle schema, generated columns, constraints, triggers, indexes |
| Background | `worker.js`, `lib/jobs/cleanup-sql.mjs` | 13 pg-boss handlers, orphan S3 cleanup,SMTP |
| Tooling | `migrate.js`, `cli.js`, `scripts/stack.sh`, `tests/`, `e2e/`, `scripts/screenshots.ts` | Migrations, operator bootstrap CLI, stacks, verification |

![Workspace home: persistent rail, sidebar and top bar](../screenshots/04-workspace-home.png)

## Configuration and safety rails

- **`lib/env.ts`** parses runtime configuration once with Zod. Production refuses to boot with development defaults for `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY`, `JOB_SECRET` or the published RustFS credentials. Scripts, migrations, the worker and test tooling read operational variables directly from `process.env`.
- **Runtime branding** (`APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL`, `APP_PRIMARY_COLOR`) is validated server-side (strict origin and `#rrggbb`) so one image serves multiple operators.
- **i18n** uses `next-intl` catalogs in `messages/en.json` and `messages/ja.json` for UI strings, validation messages, action errors, emails and date formats.
- **Security headers** are request-time, so the Docker image built before runtime env is loaded still knows the configured `files.` host.

## Where to go next

- [02 — Identity and sign-in](02-identity.md) for how a person gets a `Ctx`
- [03 — Authorization and tenancy](03-authorization.md) for what `assertCan()` allows
- [04 — Data model and database rules](04-data-model.md) for the shape of the database
