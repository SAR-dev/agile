# 12 — Integrations, webhooks and automations

Agile connects outward through **signed outbound webhooks** and inward through **verified Git/CI receivers** and **generic HMAC endpoints**. Inbound events write development links and fire **automation rules**; outbound deliveries are queued, signed and retried. The REST API (`/api/v1`) offers workspace-scoped token access for scripts.

![API token management: prefixes and scopes](../screenshots/13-api-tokens.png)

## Inbound event pipeline

```mermaid
flowchart TD
    In["POST /api/integrations/[provider]<br/>github | gitlab | generic"] --> Size["MAX_BODY_BYTES = 1 MB<br/>+ IP rate limit 300/min"]
    Size --> Endpoints["enabledEndpointsForProvider(provider)<br/>active workspace + active creator membership"]
    Endpoints --> Sig["signatureMatches(rawBody, secret)<br/>GitHub HMAC-SHA256<br/>GitLab token · Generic HMAC or token<br/>constant-time compare"]
    Sig --> One{"exactly one<br/>secret matched?"}
    One -- No --> U401["401 Unauthorized"]
    One -- Yes --> Payload["parsePayload (JSON or GitHub form)<br/>workspace proven by secret, not URL"]
    Payload --> Receipt["deliveryIdFor(headers/payload)<br/>INSERT webhook_receipts ON CONFLICT DO NOTHING"]
    Receipt --> Dup{"new receipt?"}
    Dup -- No --> Dedup["200 {ok:true, deduplicated:true}"]
    Dup -- Yes --> Proc["processDelivery()"]
    Proc --> Generic{"provider = generic?"}
    Generic -- Yes --> GW["dispatchGenericWebhook()<br/>match webhook.received rules"]
    Generic -- No --> Norm["normalizeEvent()<br/>PRs, pushes, branch creation,<br/>GitHub check_run / commit status,<br/>GitLab pipeline → normalized events"]
    Norm --> Store["storeEvent(): upsertDevLink + applyCheckResult"]
    Store --> Trig["dispatchDevLinkTriggers()<br/>pr.opened · pr.ready · pr.merged · pr.closed<br/>pr.checks_failed<br/>pr.review_requested · pr.changes_requested · pr.approved<br/>→ runAutomations"]
    Proc --> Log["recordDelivery() (last 20 per endpoint, plus each repository's latest)<br/>on error: DELETE receipt so provider retry works"]
```

Key invariants:

- **Workspace identity comes from the matching secret**, never from a URL parameter; zero or ambiguous matches return 401.
- **Idempotency:** `(endpoint_id, external_id)` unique in `webhook_receipts`; a duplicate returns 200 with `deduplicated: true`. On processing failure the receipt is deleted so a provider retry is handled rather than swallowed.
- **Ticket keys** are extracted from branch names (`extractBranchKeys`) and text (`extractTicketKeys`); unknown keys are counted in a note and never fail the delivery (2xx prevents endless provider retries).
- **Review status** is stored per reviewer on the PR/MR link and summarised as changes requested > approved > review requested. Review triggers fire only when that summary changes. "Approved" means one reviewer approved, not that branch protection is satisfied. Older GitLab versions may not send a delivery for "Request changes".
- **Workflow presets** are ordinary rules. `prDraft` (`pr.opened`) and `openPullRequests` (all `pr.*`) are event conditions; "merged → Done" requires no open PR, and the "opened" presets only move tickets not yet started. Rules saved earlier are not changed.
- **Deployments** (`deployment_status`, GitLab deployment events, or `type: "deployment"` on the `generic` endpoint, which requires a delivery ID) are matched to tickets by commit SHA (commit links, PR/MR head and merge commits), branch link and named keys. The link is updated per deployment (generic: per environment and commit), older timestamps are ignored, and no automations fire. A `generic` deployment does not also fire `webhook.received`.
- **Board cards** read PR/MR links for all visible tickets in one query (`listCardGitStatus`).
- **Deleted branches** close their existing links and never create one.
- **Development links** (`ticket_dev_links`) store `removed_at`: unlinking a mislinked branch/PR requires `ticket:edit` and prevents later events from resurrecting it or running automations. `upsertDevLink` locks `(provider, external_id, ticket_id)` and emits `dev_link_added`/`dev_link_updated` activity only on real changes.
- **Two-way sync** (`git_connections`, `project_repositories`): one server-wide GitHub App (credentials in env; rows carry installation ids) or per-workspace GitLab project/group tokens (encrypted) plus base URL. Mappings link a repository to a project and enable ticket branch creation (standard `<user>/<KEY>-<slug>` naming, idempotent), a one-time "Linked to `<KEY>`: <url>" PR/MR comment (claimed atomically via `ticket_dev_links.sync_commented_at`, no ticket titles), and backfill of open + 30-day-recent PRs/MRs through the normal normalize→store path with no automations and no comments. Provider calls go through the DNS-pinned, redirect-free guarded client (`lib/integrations/http.ts`) extended to GET/POST with an optional CA anchor; private GitLab hosts need the operator-only `GITLAB_PRIVATE_HOSTS` allowlist (blocked ranges stay blocked).
- **CI results** are matched by commit SHA (or `headSha` / named external ids for PRs) and stored per check name; summary `failed > passed > pending`. Only the delivery that performs a merge fires `pr.merged`.

## Outbound webhooks and chat notifications

```mermaid
sequenceDiagram
    autonumber
    participant Src as "Post-commit trigger<br/>fireTicketCreated / fireCommentAdded /<br/>fireSprintCompleted / firePagePublished /<br/>automation action"
    participant Emit as lib/webhooks/emit.ts
    participant DB as webhook_deliveries
    participant W as worker.js webhook.deliver
    participant Dest as "Destination URL<br/>(Slack / Discord / Teams / HTTP)"

    Src->>Emit: emitWebhookEvent(event, data) (never throws into caller)
    Emit->>DB: for each matching subscription:<br/>INSERT delivery (pending) + enqueueDelivery<br/>retryLimit 4, retryDelay 30 s, backoff
    W->>DB: pg_advisory_lock('webhook-delivery:' + id)<br/>re-read settled row, claim by attempts++
    W->>W: validateWebhookUrl() DNS-checked pinned address<br/>(blocks reserved/link-local/metadata, no redirects)
    alt chat destination
        W->>W: chatBody(): ≤1900 chars,<br/>escape Slack angle brackets & @everyone/@here
    else generic HTTP
        W->>W: {event, deliveryId, workspaceId, createdAt, data}
    end
    W->>Dest: pinnedPost() signed x-agile-signature = sha256=<br/>x-agile-event · x-agile-delivery (10 s, 64 KB cap)
    alt 2xx
        W->>DB: status = delivered
    else failure
        W->>DB: pending until attempts = 5 → failed
    end
```

Secrets are encrypted in `webhook_subscriptions` and rotatable; `webhook_deliveries` keeps the last 20 verified inbound deliveries per endpoint and outbound attempt history for 30 days. In `sweep` mode, `deliverDueWebhooks()` claims ≤ 25 oldest pending rows with `FOR UPDATE SKIP LOCKED`.

## Automation rules

```mermaid
flowchart LR
    Trig["18 triggers<br/>ticket.created/updated/status/...,<br/>comment.added, page.published,<br/>sprint.completed, due_within_days,<br/>schedule, pr.*, webhook.received"] --> Ctx["rulesForTicket()<br/>workspace or project scope<br/>+ checkActor()"]
    Ctx --> Cond["matchesConditions()<br/>eq · neq · contains · before · after<br/>{any:[...]} OR groups"]
    Cond --> Engine["runAutomations()<br/>AsyncLocalStorage depth guard<br/>(rule actions cannot re-trigger rules)"]
    Engine --> Steps["16 action types in order:<br/>set_status · set_field · assign · add_comment ·<br/>add/remove_label · create_ticket ·<br/>create_from_template · call_webhook ·<br/>notify (in-app only) · send_chat_message ·<br/>link_ticket · complete_children ·<br/>rollup_estimate · if · for_each"]
    Steps --> Record["recordAutomationRun()<br/>succeeded | failed | partial<br/>snapshotted rule name + action detail"]
```

- **Limits:** `MAX_RULE_ITEMS = 20`, `MAX_BLOCK_DEPTH = 2`, `MAX_FOR_EACH_TICKETS = 100`. `if` re-reads the current ticket so earlier steps are visible; `for_each` claims its budget up front (targets `subtasks`, `parent`, `linked`).
- **Actor invariant:** rules run as their creator/actor through normal services with `loadCtxForUser(actorId)`. `checkActor()` pauses rules on archived workspaces and disables a rule with `disabled_reason = actor_left | actor_deactivated | actor_no_access`, recording one `automation_runs` row explaining why.
- **Scheduling:** `automation-due` claims due-date rules via `automation_rule_fires` (`ON CONFLICT DO NOTHING`, release on failure); `automation-schedule` claims `next_run_at` before work and replays up to 10 missed dates for `create_from_template`; `sprint.cycles` uses a session advisory lock (`sprint-cycle:<projectId>`) for automatic sprint cycles.
- **Notification actions are in-app only**, dropping recipients who cannot view the ticket.

## REST API v1

`/api/v1/workspaces/[ws]/...` is documented by `/api/v1/openapi.json` (OpenAPI 3.1 generated from Zod schemas via `z.toJSONSchema`). Routes cover projects, tickets and status transitions, sprints start/complete, search, wiki read and token administration.

```text
apiRoute → requireApi(request)
             ├─ Bearer token → SHA-256 → api_tokens (not revoked, not expired)
             ├─ creator active + current membership in token's workspace
             ├─ Ctx confined to that workspace + apiScopes
             └─ rateLimitGuard("api:" + tokenId, 300 req/min)
         → apiWorkspace(ctx, slug) (other workspaces 404)
         → Zod body / service
         → apiOk / apiError (400 validation · 401 unauthorized ·
                             403 forbidden · 404 not_found ·
                             409 conflict · 429 rate_limited · 500 error)
```

Tokens are `agt_` + 256 random bits, shown once, stored only hashed with a display prefix, expire after 90 days, and **cannot manage tokens** (`assertSessionTokenManagement()` rejects any `ctx.apiTokenId`). Creation and revocation require `workspace:manage` and are audit-logged.

## Next

[13 — Personal, feedback and system admin](13-personal-feedback-admin.md) covers private data and the operator plane.

**Repository connect and health.** Deliveries from a mapped repository record `integration_deliveries.repo_full_name`, which drives the per-repository status. The connect flow stores its status choices as project automation rules (`lib/integrations/status-rules.ts`). Removing a mapping or connection deletes only hooks carrying this workspace's `?source=<endpoint id>`.
