# Wave 7 implementation plan — Dev-tool integrations

Status: planned 2026-12-12, implementation starting with G1.
Companion to `docs/management-features.md` (Wave 7 section). Exit criterion:
pushing a branch or PR that names an issue key shows up on the issue and
can move its status.

## Ground rules (from the wave spec)

- Webhook secrets only, **no OAuth apps** (roadmap non-goal).
- GitHub first; GitLab/Gitea/Forgejo adapters behind the same normalized core.
- A3's secret handling is the model: secrets encrypted at rest
  (`lib/crypto/secret-box.ts`, AES-256-GCM via `encryptSecret`), shown once
  (`SecretReveal`), rotatable in place, verification before any processing.
- Every integration surface goes through `can()`/workspace scoping like any
  other tenant data; inbound events carry no user session, so the endpoint
  record (workspace + provider + secret) is the authority, and every write
  is scoped to that endpoint's workspace.

## What already exists (reuse, don't rebuild)

| Asset                                                                                                                        | Where                                                                  | Reuse for                                               |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------- |
| Outbound webhook subscriptions + encrypted secrets, show-once creation, rotation, test ping                                  | `lib/webhooks/service.ts`, `webhookSubscriptions` (`db/schema/api.ts`) | Inbound endpoint secrets mirror this exactly            |
| HMAC-SHA256 signing (`signPayload`, `sha256=` prefix) + verify helpers (`safeEqualHex`, `sha256Hex` in `lib/auth/crypto.ts`) | `lib/webhooks/*`, `lib/auth/crypto.ts`                                 | Inbound verification (GitHub header format matches)     |
| Delivery ledger + worker retries/backoff, `EventLog` UI                                                                      | `webhookDeliveries`, `worker.js` (`webhook.deliver`)                   | Inbound receipts ledger (dedupe) follows the same shape |
| Outbound emit points (`fireIssueCreated`, `firePagePublished`, …) post-commit                                                | `lib/automations/triggers.ts`                                          | Inbound fan-out hook sits beside them post-commit       |
| Automation engine: triggers, conditions (`evaluate.ts`), actions, depth guard, run log (A11b)                                | `lib/automations/*`                                                    | G6 PR triggers, G9 generic trigger                      |
| `DevelopmentPanel` / `DevLinkItem` (kinds, state lozenge, empty/loading/error)                                               | `components/issues/dev-link-panel.tsx` (Wave 0)                        | G4 panel renders G1 data with no new UI primitives      |
| Issue timeline (`issueEvents` + `issue-activity.ts` sentences)                                                               | `lib/issues/read-model.ts`                                             | Dev-link activity rows                                  |
| SSRF URL guard for outbound                                                                                                  | `lib/webhooks/url-guard.ts`                                            | G11 chat preset URLs must pass the same guard           |

## G1 — External-links model (foundation)

**Schema (migration 0056):**

- `issue_dev_links`: `id`, `workspace_id` (denormalized for scoping queries,
  cascade), `issue_id` (cascade), `provider` text (`github|gitlab|gitea|forgejo|generic`),
  `kind` text (`branch|pr|mr|commit|deployment`, code-constrained),
  `external_id` text (provider-native id or URL — the dedupe key),
  `title`, `url`, `state` text (`open|draft|merged|closed|active|failed|success|unknown`, code-constrained),
  `detail` jsonb (branch/sha/author extras, provider-shaped),
  `created_by` nullable (endpoint creator for manual links; null for inbound),
  `last_seen_at`, timestamps. Unique `(provider, external_id, issue_id)`;
  index `(issue_id, last_seen_at desc)`.
- `issue_event_type` += `dev_link_added`, `dev_link_updated`.

**Service (`lib/devlinks/service.ts`):**

- `DevLinkView` mirrors the panel's `DevLink` shape plus ids/dates.
- `upsertDevLink({ workspaceId, provider, kind, externalId, issueKey?, url, title, state, detail, actorId })`:
  resolves the issue by key **inside the workspace** (project key + number
  join — unknown keys return `null`, never guess across workspaces); upserts
  on the unique triple; writes a timeline event only on first sight or an
  actual state/title change, so webhook redeliveries are no-ops (idempotent).
- `listDevLinks(ctx, workspaceId, key)` asserts `issue:view` via
  `issueByKey` (same pattern as worklogs) and returns newest-first.
- Manual linking is API/service-level in G1 (auto-link is G3); no manual-link
  UI in this wave — the panel is read-only.

**UI (G4 is the consumer, but the section lands with G1 data):** see G4.

**Tests:** upsert create/dedupe/state-change events, unknown-key ignore,
cross-workspace isolation, list permission (outsider NotFound), panel
view-model mapping.

**Mock:** `issueDevLinks` fixtures + `/issue/:key/devlinks` route + README
per the AGENTS.md mock checklist.

## G2 — Inbound webhook receiver

**Schema (migration 0057):**

- `integration_endpoints`: `id`, `workspace_id` cascade, `provider` text,
  `name`, `secret` (encrypted, `encryptSecret`), `enabled`, `created_by`
  restrict, timestamps. One row = one subscribable endpoint a provider can
  POST to; the secret is the credential.
- `webhook_receipts`: `id`, `endpoint_id` cascade, `external_id` text
  (provider delivery id), `received_at`; unique `(endpoint_id, external_id)`
  — redeliveries dedupe before any processing.

**Route:** `POST /api/integrations/[provider]` (app/api/integrations/[provider]/route.ts)

1. Read the **raw body** (`request.text()`) before any parsing; cap at
   1 MiB (over → 413). Signature verification needs the exact bytes.
2. Resolve enabled endpoints for `(workspace?, provider)`: providers deliver
   to one URL per workspace, so the URL carries the workspace:
   `/api/integrations/{provider}` + `?workspace=<slug>` is brittle — instead
   the endpoint secret is matched by verifying the signature against each
   candidate endpoint of that provider (constant-time compare of expected
   vs supplied digest). No candidate verifies → 401. This keeps URLs the
   way GitHub expects (no query secrets in logs).
3. Verify per provider: GitHub `X-Hub-Signature-256: sha256=<hmac hex>`
   (existing `signPayload`/`safeEqualHex`); GitLab `X-Gitlab-Token` (plain
   token, constant-time); Gitea/Forgejo `X-Gitea-Signature` /
   `X-Forgejo-Signature` (HMAC hex, no prefix).
4. Dedupe on the provider delivery id (`X-GitHub-Delivery`, `X-Gitlab-Event-UUID`,
   `X-Gitea-Delivery`, …) via `webhook_receipts` insert; duplicates → 200 no-op.
5. Normalize (pure functions per provider, unit-tested with fixture payloads;
   all four providers land in this item — see Decisions):
   `pull_request`/`merge_request` opened/synchronized/closed/merged/ready,
   `push` (commits), `create` branch, deployment events where present.
   Each normalized event = `{ action, devLinks: [...], issueKeys, raw }`.
6. Apply: for each dev link × issue key → `upsertDevLink` (G1). Unknown keys
   are counted and logged, never error the delivery (providers retry on
   non-2xx, which would resend the whole batch).
7. Automation fan-out (G6) runs **after** links persist; failures log, never
   fail the delivery.

**Management UI:** workspace settings → Integrations section: create endpoint
(provider select → show-once `SecretReveal` with the exact URL + secret to
paste into the provider), rotate, enable/disable, delete, last-received
time. Gated `workspace:manage` like outbound webhooks. No OAuth anywhere.

**Tests:** signature acceptance/rejection per provider with signed fixture
payloads, dedupe on redelivery, missing-secret endpoint disabled, payload
cap, unknown workspace/key isolation, normalization units.

## G3 — Auto-link by issue key

- Extraction (`lib/devlinks/keys.ts`, pure): `/\b[A-Z][A-Z0-9]+-\d+\b/`
  over branch ref, PR title + body, each commit subject/message. Dedupe per
  event; cap at 10 keys per dev object (defense against pasted logs).
- Resolution reuses G1's workspace-scoped key lookup; G2 adapters emit
  `issueKeys` already extracted — G3 is those adapters + the extractor,
  tested directly. Manual `upsertDevLink` calls (seed, tests, future UI)
  pass keys explicitly.

## G4 — Development panel

- `lib/issues/view-data.ts` gains `devLinks` (soft section like worklogs).
- `components/issues/issue-dev-section.tsx` (client wrapper, mirroring
  worklogs-section): maps `DevLinkView` → panel `DevLink` (state label/tone
  mapping in one place: open→progress, draft→neutral, merged/success→done,
  failed→danger, closed→neutral), formats times with the locale. Rendered
  in `IssueView` between relations and attachments. Empty state comes from
  the panel itself; manual-link affordance is out of scope for this wave.
- i18n: `issues.devState.*` labels (en/ja).

## G6 — PR automation presets

- Triggers added to the engine catalogue: `pr.opened`, `pr.ready`,
  `pr.merged`, `pr.closed`, `pr.checks_failed`. The G2 adapter layer maps
  provider actions to these (merged is its own action; closed-unmerged →
  `pr.closed`; review-requested/draft-cleared → `pr.ready`; CI concl. from
  `check_run`/`status` events → `pr.checks_failed`).
- Fan-out: after `upsertDevLink`, for each affected issue load its detail
  and `runAutomations(trigger, workspaceId, detail)` — depth-guarded like
  all rules, recorded in the A11b run log. Condition evaluation reuses
  `evaluate.ts` against the issue (type/status/priority conditions work
  as-is).
- Recipes in the gallery: "PR merged → Done", "PR opened → In progress",
  "Checks failed → comment" (names/descriptions in `workspace` messages).
- Tests: adapter mapping units + engine firing on synthetic normalized
  events (no HTTP needed) + run-log rows.

## G9 — Generic inbound webhook trigger

- Provider `generic` endpoints (G2 table): verification accepts an optional
  HMAC signature header **or** the endpoint secret as `X-Agile-Token`
  (constant-time compare) — documented as token auth, since generic callers
  (monitoring, CI) may not sign.
- Trigger `webhook.received` in the engine. Conditions evaluate against a
  flattened payload view: `{ provider, eventType, ...topLevelScalars }`
  matched through `matchesConditions` with a synthetic evaluable whose
  fields come from the payload (documented field set; nested paths are out
  of scope for v1).
- Actions: any engine action **when the payload resolves an issue**
  (`issueKey` field in payload → detail loaded). Payloads without a
  resolvable issue can still `call_webhook`-re-emit (the re-emit action is
  the generic escape hatch). This constraint is stated in the UI help text.
- Dedupe via `webhook_receipts` (external id from `X-Agile-Delivery-Id` or
  `idempotency-key` header, else payload `id`); rate limit per endpoint
  (token-bucket in `rate_limits`, reuse D7 pattern, e.g. 300/min);
  1 MiB payload cap shared with G2.
- Tests: dedupe, token auth, condition matching, issue-less re-emit,
  rate-limit refusal.

## G11 — Chat notification presets

- Preset cards (Slack/Discord/Teams) in the outbound-webhooks settings UI:
  choose preset → name/url prefilled from a template the user completes
  (webhook URLs are secrets — never prefilled with real-looking values),
  events default `["*"]`. Creation still goes through the existing
  subscription service + SSRF url-guard (chat hosts are public https, so
  they pass; private-IP URLs keep failing as today).
- Tests: preset shape units only (creation path already covered).

## Mock API checklist (per item, AGENTS.md)

Each read surface gets fixture parity in the same commit: dev-links per
issue (G1), integration endpoints list (G2, secrets never exposed — counts
and last-received only), receipts not exposed (operational log, like
deliveries are). Mutations (toggle/rotate/create) stay uncovered by design.

## Sequence & verification

1. **G1** schema+service+panel data → tests → browser (seeded dev links on DEMO-1 via service call in a script, panel screenshot desktop/mobile).
2. **G2** endpoints+receiver+adapters → signed-fixture tests → curl-driven
   end-to-end against the dev server (real HTTP signature flow), then the
   settings UI screenshot.
3. **G3** extractor + adapter keys → unit tests (mostly inside G2 commit if
   it lands together; kept separate if G2 grows).
4. **G4** panel section → screenshot evidence from step 1's data.
5. **G6** triggers+recipes → engine tests with synthetic events.
6. **G9** generic provider+trigger → route tests.
7. **G11** preset cards → UI screenshot.

Wave gate at the end: full Vitest, build, targeted Playwright
(automations, notifications, issue-flow), docs status block in
`management-features.md`, push.

## Decisions (confirmed 2026-12-12)

1. **Endpoint identity = secret-verified candidates**, not workspace-in-URL:
   the URL is provider-stable (`/api/integrations/github`) and the workspace
   is proven by the signature. Trade-off: verification tries each enabled
   endpoint secret of that provider (bounded by enabled count; fine at
   self-host scale).
2. **Dev-link events on the issue timeline** only for first-seen and
   state/title changes — pure re-deliveries and detail merges stay silent.
3. **G9 issue-less payloads** can only re-emit webhooks in v1 (no issue to
   act on); extending actions to issue-less contexts is a later decision.
4. **Manual dev-link entry UI** is out of scope: links arrive via webhooks
   (or the G5 clipboard branch button, already shipped). A future item can
   add paste-a-PR-URL linking reusing `upsertDevLink`.
5. **All four providers land in the G2 item** (GitHub, GitLab, Gitea,
   Forgejo adapters against the normalized core), not GitHub-first
   sequencing. G3/G4/G6 then build on the complete receiver.
