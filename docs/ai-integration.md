# AI integration: bring your own AI server

Status: implementation plan, not yet built. Audience: maintainers and operators.

This document proposes a minimal, opt-in AI feature for the Jira + wiki app: each workspace can connect its own OpenAI-compatible AI server. No provider key is shipped by the project.

## 1. Summary and recommendation

The app currently has **no AI feature**: `docs/decisions.md` says AI is out of scope, `db/migrations/0005_drop_ai.sql` dropped the old AI tables, and only an unused `ai:use` action remains in `lib/permissions/can.ts`. This plan turns that leftover into a small, self-hosted-friendly feature instead of reviving the old AI assistant.

| Question         | Decision                                                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider         | One **OpenAI-compatible chat-completions** endpoint per workspace (OpenAI, OpenRouter, vLLM, LM Studio, Ollama via `/v1`, …). No provider-specific SDK.                                             |
| Where configured | `/w/[ws]/settings/ai`, next to General, Members, Invites and Storage.                                                                                                                               |
| Who configures   | Workspace **owners** via `workspace:manage`. This app has no "workspace admin" role; owner is the role the requirement means.                                                                       |
| Who uses         | Members with `ai:use` **and** edit access to the issue/page.                                                                                                                                        |
| First capability | **Draft an issue description** from the title, type, status and current text. The result is previewed and inserted by the user; it is never saved automatically.                                    |
| Transport        | **Non-streaming server action.** No route handler in v1.                                                                                                                                            |
| Secret           | AES-256-GCM with a dedicated `AI_ENC_KEY`, bound to the workspace id as AAD.                                                                                                                        |
| Egress           | HTTPS to public hosts. Private/loopback hosts only when the operator sets `AI_ALLOW_PRIVATE_NETWORK=1`. Metadata/link-local is always blocked. Resolved IP is pinned; redirects are never followed. |
| Audit            | Existing `admin_audit` table, actions prefixed `ai_settings:`, never the key.                                                                                                                       |
| Limits           | Postgres fixed-window `rate_limits` per user and per workspace, plus provider timeouts and `max_tokens`.                                                                                            |
| Prompt storage   | None. No prompts or completions are stored in v1.                                                                                                                                                   |

## 2. Where this fits in today's code

- `lib/permissions/can.ts` already has `ai:use` in `MEMBER_ALLOWED`; `workspace:manage` is owner-only. No new permission concept is needed.
- `lib/auth/crypto.ts` implements AES-256-GCM (`encryptSecret` / `decryptSecret`) with a key derived by SHA-256 and a compact `iv.tag.ciphertext` format. The AI key reuses the same construction, not a second one.
- `db/schema/workspaces.ts` holds workspace-owned tables; `db/schema/identity.ts` holds `rate_limits`; `db/schema/admin.ts` defines `admin_audit`.
- `app/actions/workspaces.ts` is the template for a workspace-scoped action: parse with Zod, `requireCtx()`, `getBySlugScoped()`, `assertCan()`, call the service, `refreshWorkspacePages()`.
- `app/w/[ws]/settings/page.tsx` and `settings/storage/page.tsx` show the settings page shape.
- `components/shell/workspace-shell.tsx` defines the settings sidebar; `components/shell/shell-nav.ts` maps the URL to the active item.
- `components/wiki/editor-shell.tsx` is the shared TipTap editor used by both the issue description and wiki pages, so one optional AI toolbar entry serves both.
- `lib/auth/rate-limit.ts#checkRateLimit(key, limit, windowMs)` is the existing rate limiter.
- `docs/decisions.md` currently says "No AI assistant" and `docs/architecture.md` lists "server-side AI assistant" as a non-goal. Both change in phase 0.

## 3. Product scope

### 3.1 What an owner configures

Settings → AI has exactly four inputs:

1. **Base URL** — the API root, e.g. `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`, `http://192.168.1.20:11434/v1` (Ollama), `http://localhost:1234/v1` (LM Studio).
2. **Model** — a free-text name, e.g. `gpt-4o-mini`, `llama3.2`, `qwen2.5-coder`. No model fetch in v1.
3. **API key** — optional, because Ollama and many local servers need none. Sent as `Authorization: Bearer <key>` when present.
4. **Enabled** — a switch. Disabled hides the entry points and refuses every assist action.

There is exactly **one configuration per workspace**, not per project or per user. There is no global/default server.

The page also offers a **Test connection** action, a **Remove configuration** action (AlertDialog) and a masked key display (`••••••••`, "Stored key") with Replace/Remove. No characters of the key are ever returned.

### 3.2 First useful capability

**Draft an issue description.**

Entry point: an "AI draft" button in the issue description editor toolbar (only when AI is enabled and the user can edit). It opens a dialog with an optional instruction and a **Generate draft** button. The result is previewed with **Insert below**, **Replace description** (after confirmation) and **Discard**.

The text is inserted as plain paragraphs through TipTap commands, never as HTML, and the normal explicit **Save** path is the only database write, preserving the draft/`expectedUpdatedAt` conflict model.

Summarising a wiki page is the second capability, added later on the same plumbing.

### 3.3 Explicit non-goals for v1

- No chat assistant or conversation history.
- No embeddings, semantic search or vector database.
- No automatic triage, assignment or saving.
- No streaming, tool calling or agents.
- No multiple providers per workspace, personal keys, billing or token accounting.
- No background AI jobs in the worker.
- No AI on public pages.

## 4. Permissions

### 4.1 Matrix

| Capability                                     | Owner                    | Member                          | Outsider / other workspace | System admin  |
| ---------------------------------------------- | ------------------------ | ------------------------------- | -------------------------- | ------------- |
| Open Settings → AI                             | yes                      | yes, read-only                  | not found                  | yes           |
| Save / test / enable / disable / remove config | yes (`workspace:manage`) | no                              | no                         | yes, as owner |
| Use AI on an issue                             | yes if enabled           | yes if enabled and `issue:edit` | no                         | yes           |
| Use AI on a wiki page                          | yes if enabled           | yes if enabled and `page:edit`  | no                         | yes           |
| Read the API key                               | never                    | never                           | never                      | never         |

### 4.2 How `ai:use` is used

Configuration is ordinary workspace settings and uses `workspace:manage`. `ai:use` stays in `MEMBER_ALLOWED`; no new action is added.

Every assist call checks, in order:

1. `assertCan(ctx, "ai:use", { workspaceId })`.
2. The `workspace_ai_settings` row exists and is enabled.
3. Resource access: `issue:edit` or `page:edit` (which enforces wiki space access).
4. Rate limit (`ai:use:<userId>` and `ai:use:ws:<workspaceId>`).
5. A usable config (base URL, model, decryptable key if stored).

The entry point is hidden when unavailable, but the action repeats all five steps.

### 4.3 Secret visibility

The settings DTO never includes the key:

```ts
type AiSettingsView = {
  baseUrl: string | null;
  model: string | null;
  enabled: boolean;
  hasApiKey: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
};
```

Only the internal loader selects `api_key_enc`. System admins can replace a key but cannot read it.

## 5. Data model and secrets

### 5.1 Drizzle table

New file `db/schema/ai.ts`, exported from `db/schema/index.ts`:

```ts
export const workspaceAiSettings = pgTable("workspace_ai_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  baseUrl: text("base_url").notNull(),
  model: text("model").notNull(),
  /** Null when the server needs no key (Ollama, LM Studio, …). */
  apiKeyEnc: text("api_key_enc"),
  enabled: boolean("enabled").notNull().default(false),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

No enum, no extra index (the PK is the lookup), no stored key suffix, no prompts or completions.

### 5.2 Migration

1. Add the schema file and export it.
2. `pnpm drizzle-kit generate` → a new migration plus snapshot/journal entry.
3. Review the SQL and append the shared trigger:

   ```sql
   CREATE TRIGGER "workspace_ai_settings_set_updated_at"
   BEFORE UPDATE ON "workspace_ai_settings"
   FOR EACH ROW EXECUTE FUNCTION set_updated_at();
   ```

4. Optional defence-in-depth: `CHECK (length(base_url) <= 2048)`, `CHECK (length(model) BETWEEN 1 AND 200)`, `CHECK (api_key_enc IS NULL OR length(api_key_enc) <= 8192)`.
5. `pnpm migrate` on dev, then run the unit suite. `resetTestDb()` truncates `workspaces … CASCADE`, so the new table is cleaned automatically.

### 5.3 Secret encryption

Extract the existing construction into `lib/crypto/secret-box.ts`:

```ts
export function encryptWithKey(plain: string, keyMaterial: string, aad?: string): string;
export function decryptWithKey(stored: string, keyMaterial: string, aad?: string): string;
```

- Key: `createHash("sha256").update(keyMaterial).digest()`.
- AES-256-GCM, 12-byte IV, auth tag, `iv.tag.ciphertext` base64url (same format, so TOTP secrets keep working).
- AI passes `workspace:${workspaceId}` as AAD, so a ciphertext copied to another workspace fails to decrypt.
- `lib/auth/crypto.ts` keeps its exports and delegates with `env.TOTP_ENC_KEY`; `lib/ai/secret.ts` wraps the helper with `env.AI_ENC_KEY`.
- A decryption error becomes `ValidationError("The stored AI key cannot be decrypted. Enter it again.")`, never a 500 and never the ciphertext in a log.

Rotating `AI_ENC_KEY` makes saved keys unreadable; the owner re-enters them. Backups contain ciphertext only.

### 5.4 Environment variables

```ts
AI_ENC_KEY: z.string().min(32).default("dev-only-ai-encryption-key-change-me-000000"),
AI_ALLOW_PRIVATE_NETWORK: z.string().default("0").transform((value) => value === "1" || value.toLowerCase() === "true"),
```

| Variable                   | Default        | Production                     | Purpose                                                                             |
| -------------------------- | -------------- | ------------------------------ | ----------------------------------------------------------------------------------- |
| `AI_ENC_KEY`               | dev-only value | **Required secret**            | AES-256-GCM key for workspace AI API keys. Rotating requires re-entering every key. |
| `AI_ALLOW_PRIVATE_NETWORK` | `0`            | `0` unless self-hosting Ollama | Allow AI servers on loopback/private networks.                                      |

Both go in `.env.example` and `docs/env.md`. If `NODE_ENV=production` and `AI_ENC_KEY` is still the development default, saving a key fails with `ValidationError("AI key encryption is not configured on this server")`.

## 6. SSRF and outbound security

The server fetches a URL a workspace owner controls, so this gets its own pure module, `lib/ai/url-policy.ts`, with an injectable resolver.

### 6.1 URL rules

`validateAiBaseUrl(raw, { allowPrivateNetwork, resolve })` returns `{ url, address, family }` or throws `ValidationError`.

1. Parse with `new URL`; only `http:`/`https:`.
2. Reject userinfo, query strings and fragments.
3. Reject an empty host; normalise trailing slashes; reject a path ending in `/chat/completions`.
4. **HTTPS to a public host is always allowed.**
5. **HTTP is only allowed when the resolved target is loopback/private AND `AI_ALLOW_PRIVATE_NETWORK` is true.**
6. **Private/loopback targets require the flag even over HTTPS.** The flag is deployment-level, not a workspace checkbox.
7. Always block metadata/link-local (`169.254.0.0/16`, `fe80::/10`, `metadata.google.internal`, `100.100.100.200`, `fd00:ec2::254`), unspecified, multicast, and IPv4-mapped forms of blocked addresses.
8. Resolve with `dns.lookup(host, { all: true })`; **if any address is blocked, reject**.
9. Normalise IPv6 brackets, lowercase hostnames, strip one trailing dot.

### 6.2 DNS rebinding and redirects

- The client connects to the validated address with a custom `lookup` on `https.request`, keeping SNI and `Host` from the hostname. This closes the resolve-then-connect race.
- **No redirects.** Any `3xx` is `UpstreamError("The AI server redirected. Configure its final URL.")`. Never forward `Location` or resend Authorization.
- TLS verification stays on; never `rejectUnauthorized: false`.

### 6.3 Request limits

| Limit                              | Value                              |
| ---------------------------------- | ---------------------------------- |
| Test connection timeout            | 10 s                               |
| Assist timeout                     | 45 s                               |
| Response body cap                  | 1 MiB                              |
| Max output tokens                  | 700 (draft), 1 (test)              |
| Title / instruction / current text | 300 / 500 / 12 000 chars           |
| Model name                         | 1–200 chars, no control characters |
| Base URL                           | ≤ 2048 chars                       |
| API key                            | 1–4096 chars, trimmed              |

### 6.4 Logging and redaction

- Add `apiKey`, `apiKeyEnc` and `authorization` to the pino redact list.
- Log metadata only: `{ workspaceId, userId, model, host, status, durationMs, outcome }`. Never headers, bodies, prompts, completions or the base URL path.
- Provider error bodies are mapped to our own messages; never returned or logged verbatim.
- Errors must not carry the key.

### 6.5 Rate limits

| Key                        | Limit       | When                          |
| -------------------------- | ----------- | ----------------------------- |
| `ai:save:${workspaceId}`   | 30 / hour   | save, enable, disable, remove |
| `ai:test:${workspaceId}`   | 10 / 10 min | Test connection               |
| `ai:use:${userId}`         | 20 / 5 min  | every assist                  |
| `ai:use:ws:${workspaceId}` | 100 / hour  | every assist                  |

A provider `429` maps to `RateLimitError("The AI server is rate limiting requests. Try again later.")`.

### 6.6 Audit

Config changes go to `admin_audit` through a small `logAiSettingsChange()`:

| action                            | when            | detail (never the key)                                                      |
| --------------------------------- | --------------- | --------------------------------------------------------------------------- |
| `ai_settings:update`              | save            | `{ changed, host, model, enabled, key: "kept" \| "replaced" \| "removed" }` |
| `ai_settings:enable` / `:disable` | toggle          | `{ host, model }`                                                           |
| `ai_settings:delete`              | remove          | `{ host, model }`                                                           |
| `ai_settings:test`                | test connection | `{ host, model, ok, status }`                                               |

Assist usage is not audited per call; it is logged and rate-limited.

### 6.7 Threat table

| Threat                           | Mitigation                                                   |
| -------------------------------- | ------------------------------------------------------------ |
| SSRF to cloud metadata           | IP/hostname blocklist applied before every request           |
| DNS rebinding                    | Resolve once, validate every address, pin in `lookup`        |
| Redirect to an internal host     | Never follow redirects                                       |
| Key exfiltration through the UI  | Write-only key; DTO has `hasApiKey` only                     |
| Key in logs/errors               | Redaction, metadata-only logging, allowlisted errors         |
| Cost abuse by a member           | Per-user and per-workspace windows, `max_tokens`, timeouts   |
| Cross-tenant access              | Scoped loaders plus `assertCan`                              |
| Huge or slow provider body       | 1 MiB cap, abort signal, socket timeout                      |
| Malicious generated content      | Plain text only, previewed, inserted as paragraphs           |
| Prompt injection from issue text | Output is untrusted text; no tool calls, no automatic writes |

## 7. Server architecture

### 7.1 Modules

| Path                                       | Responsibility                                                     |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `lib/ai/constants.ts`                      | Timeouts, caps, rate-limit values, output tokens                   |
| `lib/ai/schemas.ts`                        | Zod for config and assist inputs                                   |
| `lib/ai/secret.ts`                         | `encryptAiKey` / `decryptAiKey` with `AI_ENC_KEY` + workspace AAD  |
| `lib/ai/url-policy.ts`                     | SSRF validation and IP classification                              |
| `lib/ai/client.ts`                         | `chatCompletion()` and `testConnection()` over `node:https`/`http` |
| `lib/ai/tasks.ts`                          | Prompt builders                                                    |
| `lib/ai/settings-service.ts`               | Load (public vs internal), save, enable, disable, delete           |
| `lib/ai/service.ts`                        | Assist orchestration                                               |
| `app/actions/ai.ts`                        | Thin server actions using `runAction()`                            |
| `components/settings/ai-settings-form.tsx` | Owner form, test button, masked key                                |
| `components/ai/ai-assist-dialog.tsx`       | Shared preview/insert dialog                                       |

### 7.2 Actions and flow

```ts
getAiSettingsAction({ slug })
saveAiSettingsAction({ slug, baseUrl, model, apiKey?, clearApiKey?, expectedUpdatedAt? })
testAiConnectionAction({ slug })
setAiEnabledAction({ slug, enabled })
removeAiSettingsAction({ slug })
assistIssueDescriptionAction({ workspaceId, issueKey, currentText?, instruction? })
```

Save: parse (absent key = keep, `clearApiKey` = remove, string = replace), authorize with `workspace:manage`, validate the URL, encrypt only a new key, upsert, optimistic `expectedUpdatedAt` check, rate limit, audit, revalidate, return the public DTO.

Assist: parse, `ai:use`, load the issue by key and require `issue:edit`, load enabled settings, check both rate limits, decrypt, build the prompt, call the provider, return `{ text }`. No database write, no event, no notification.

### 7.3 Provider call

```http
POST {baseUrl}/chat/completions
Authorization: Bearer {key}
Content-Type: application/json
```

```json
{
  "model": "<configured>",
  "messages": [{ "role": "system", "content": "…" }, { "role": "user", "content": "…" }],
  "max_tokens": 700,
  "stream": false
}
```

No `temperature` or `response_format` (local servers and reasoning models often reject them). Parsing is lenient: `content` may be a string or an array of `{ text }` parts; the result is trimmed, capped at 20 000 characters and rejected if empty.

### 7.4 Failure handling

Add a generic `UpstreamError` (code `upstream`) to `lib/errors.ts` and map it in `app/actions/_result.ts`.

| Situation           | User-visible result                                                                     |
| ------------------- | --------------------------------------------------------------------------------------- |
| No/disabled config  | `validation`: "AI is not enabled for this workspace."                                   |
| Undecryptable key   | `validation`: "The stored AI key cannot be decrypted. Enter it again."                  |
| 401/403             | `validation`: "The AI server rejected the credentials. Check the API key."              |
| 404                 | `validation`: "The model or endpoint was not found. Check the base URL and model name." |
| 400 context length  | `validation`: "The content is too long for this model."                                 |
| 400 other           | `validation`: "The AI server rejected the request. Check the model name."               |
| 429                 | `rate_limited`: "The AI server is rate limiting requests. Try again later."             |
| 5xx                 | `upstream`: "The AI server is unavailable. Try again later."                            |
| Network/DNS/TLS     | `upstream`: "Could not reach the AI server."                                            |
| Timeout             | `upstream`: "The AI server took too long to answer."                                    |
| Malformed/oversized | `upstream`: "The AI server returned an unexpected response."                            |

### 7.5 Streaming: not in v1

Non-streaming fits `ActionResult` and the existing action pattern; streaming needs an SSE route handler, abort propagation and a different client state machine, and a ≤700-token draft is a few seconds on a reasonable server. The dialog shows a spinner and an `aria-live` status. A later phase can add streaming behind the same client and UI.

### 7.6 Worker: none in v1

The call is synchronous in the request. pg-boss is for work that outlives a request; a draft must return to the same dialog.

### 7.7 Observability and privacy

One `logger.info` per provider call with numeric metadata only. No prompt or completion is stored or logged. The admin's endpoint receives issue/page content; the settings UI says so.

### 7.8 Deployment notes

- The app container needs outbound HTTPS/DNS.
- Ollama in Compose: `localhost` is the app container itself. Use the service name (`http://ollama:11434/v1`) or `host.docker.internal` with `extra_hosts`, and set `AI_ALLOW_PRIVATE_NETWORK=1`.
- Serverless deployments keep `AI_ALLOW_PRIVATE_NETWORK=0`.
- On Vercel, set `export const maxDuration = 60` on the hosting pages.

## 8. UI

### 8.1 Settings → AI

Route `app/w/[ws]/settings/ai/page.tsx` plus `loading.tsx`, following `settings/storage/page.tsx`:

- `ShellBreadcrumb items={["Settings", "AI"]}`
- `PageHeader title="AI" meta="Bring your own OpenAI-compatible server"`
- `ReadOnlyNotice` for members
- One section card with the form (`max-w-4xl`)

| Field                | Component                                | Notes                                               |
| -------------------- | ---------------------------------------- | --------------------------------------------------- |
| Base URL             | `Input`                                  | placeholder `https://api.openai.com/v1`             |
| Model                | `Input`                                  | placeholder `gpt-4o-mini`                           |
| API key              | `Input type="password"`                  | "Leave empty to keep the saved key", Replace/Remove |
| Enabled              | `Switch` + `Label`                       | disabled until configured                           |
| Test connection      | `Button variant="secondary"`             | disabled while dirty                                |
| Save changes         | primary `Button`                         | single primary action                               |
| Remove configuration | destructive `Button` in an `AlertDialog` | danger zone                                         |

States: not configured (InfoBox), configured + disabled (Lozenge "Disabled"), configured + enabled (Lozenge "Enabled"), members (read-only, no actions).

Sidebar: `item("ai", "AI", `${base}/settings/ai`)` in `workspace-shell.tsx`, `if (first === "ai") return "ai";` in `settingsNavFromPath`, `ai: Sparkles` in `SIDEBAR_ICONS`.

### 8.2 Issue entry point

- `EditorShell` gets an optional `ai` prop: `{ enabled, onGenerate }`.
- When present and editable, a "AI draft" `ToolButton` (`Sparkles`) appears at the end of the toolbar.
- `components/ai/ai-assist-dialog.tsx`: instruction `Input`, Generate with spinner, `role="alert"` error, preview in a `bg-muted rounded-lg p-3` block with `whitespace-pre-wrap`, and Insert / Replace / Discard.
- Insert parses paragraphs and calls `editor.chain().focus().insertContent(...)`; Replace confirms first.
- `aiEnabled: boolean` is added to `IssueViewData` so the full page and the side sheet agree.

### 8.3 Wiki entry point (phase 5)

Same dialog and prop, labelled "AI summarise", passed only when `PageView.canEdit` and AI is enabled. The action re-checks `page:edit` and `ai:use`.

### 8.4 Accessibility and design checks

- Dialog has a title and description; the trigger has an `aria-label`.
- Generation status is `aria-live="polite"`; errors are `role="alert"`.
- Key input is `type="password"`, `autoComplete="off"`, `spellCheck={false}`.
- No color-only state; light theme only; run Biome, `tsc`, `pnpm build` and check 1280px and 390px.

## 9. Tests

The project tests against a real Postgres; no query results are mocked. Only the provider gets a local mock HTTP server.

### 9.1 Unit tests

- `tests/ai/url-policy.test.ts` (injected resolver): the matrix in Appendix A in both modes; mixed public/private resolution rejected; metadata rejected in both modes; normalisation (trailing slash/dot, IPv6 brackets, `0x7f.1`, userinfo/query/fragment, `/chat/completions` suffix); the resolver is called once and its address returned for pinning.
- `tests/ai/client.test.ts` against `tests/ai/mock-ai-server.ts` (`node:http`, port 0): string and array content; exact request shape; Authorization present/absent; 401/403/404/400/429/500 mapping; delayed response → timeout; 302 → error with exactly one request; oversized body → error; invalid JSON → upstream error; the key never appears in error messages.
- `tests/ai/secret.test.ts`: round-trip, three-part ciphertext, wrong key and wrong AAD fail, and the auth helpers still round-trip with `TOTP_ENC_KEY`.

### 9.2 Integration tests

- `tests/ai/settings.test.ts` (five-case pattern): unauthenticated; outsider/other workspace → `NotFoundError`, no row; member → `ForbiddenError`, no change; owner CRUD; system admin manages another workspace and writes `admin_audit`; invalid input; key semantics (keep/replace/clear); stale `expectedUpdatedAt` → `ConflictError`; ciphertext at rest; DTO and audit detail never contain the key.
- `tests/ai/assist.test.ts`: disabled config → validation, no provider request; enabled + member → text, no issue update or event; other workspace issue → `NotFoundError`; rate limit; provider error mapping; captured log has no prompt, completion or key.
- `tests/factories/ai.ts` creates settings through the real encryption helper.

### 9.3 End-to-end tests

- `e2e/ai-settings.spec.ts`: owner saves a URL pointing at an in-app mock AI endpoint, model and key; sees the masked key; test connection succeeds; enable persists after reload; a member sees read-only fields and no key.
- `e2e/ai-assist.spec.ts`: with AI enabled, create an issue, generate a draft against the mock endpoint, insert, save, reload, and see the text in the description.
- Mock provider: `app/api/mock/ai/v1/chat/completions` returning a canned OpenAI-shaped completion. The e2e base URL is loopback, so the app runs with `AI_ALLOW_PRIVATE_NETWORK=1`.
- `vitest.config.mts` sets `AI_ALLOW_PRIVATE_NETWORK=1` for integration tests; CI's e2e job and local `.env` set it for the app process.

### 9.4 Security tests

- SSRF: every blocked address is rejected and a spy proves no HTTP request was made, with the private flag on and off.
- Redirect: the mock returns 302 to a second local server; the second server sees nothing.
- Key handling: grep action results, errors and logs for the plaintext key; assert the DB holds ciphertext.
- Body cap: a 5 MiB response is aborted.
- Cross-tenant: a member of workspace B cannot use workspace A's settings or issue.

### 9.5 Commands

```bash
pnpm test tests/ai
pnpm e2e -- ai
pnpm biome check .
pnpm tsc --noEmit
pnpm build
```

## 10. Phases

| Phase        | PR                                                              | Delivers                                                                                                     | Exit criteria                                                                                          |
| ------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| 0            | `docs(ai): record BYO AI server decision`                       | Rewrite the AI bullet in `docs/decisions.md`, update `docs/architecture.md`, add this document, add env rows | Docs reviewed; `AI_ENC_KEY`/flag documented                                                            |
| 1            | `feat(crypto): add keyed secret box for AI credentials`         | `lib/crypto/secret-box.ts`, auth delegation, `lib/ai/secret.ts`, env + logger redaction, tests               | Round-trip with both keys; old TOTP format works; wrong key/AAD fails; no plaintext in logs            |
| 2            | `feat(db): add workspace AI settings`                           | Schema, migration + trigger, factory, settings service, actions, settings page + nav + form, audit           | Owner CRUD; member read-only; outsider not found; key encrypted and never in the DTO/audit             |
| 3            | `feat(ai): add SSRF-safe OpenAI-compatible client`              | `url-policy`, `client`, `UpstreamError`, test action, Test connection UI, rate limits                        | URL matrix and mock tests pass; metadata blocked in both modes; no redirects; key never in errors/logs |
| 4            | `feat(issues): draft descriptions with the workspace AI server` | `tasks`, assist service/action, editor AI prop, dialog, `aiEnabled`                                          | E2E happy path; disabled/permission/error cases; preview only; no prompt stored                        |
| 5            | `feat(wiki): summarise pages with the workspace AI server`      | Page summary task, wiki entry point, space access tests, docs, final security review                         | `page:edit` matrix enforced; no cross-space leak; full suite green                                     |
| 6 (optional) | later                                                           | Streaming, persisted test status, usage counters, multiple providers                                         | Only if users ask                                                                                      |

## 11. Risks and open questions

- **DNS pinning in Node** is the trickiest code; keep the policy pure and test that `lookup` is used.
- **Provider quirks** are handled by sending only `model`, `messages`, `max_tokens`, `stream` and parsing leniently.
- **Cost abuse**: rate limits and `max_tokens` are the v1 answer; token accounting is out of scope.
- **Key rotation**: losing `AI_ENC_KEY` makes stored keys unreadable; a re-encryption CLI is a later item.
- **Private-network flag in multi-tenant deployments** must stay off.
- **Should members see the full base URL?** Recommended yes (transparency about where content goes).
- **Should a successful test be required before enabling?** V1 allows enabling without a test; the UI marks "Not tested".
- **Streaming** is deferred until latency complaints.
- **Global kill switch**: not added; operators can disable rows or leave the private flag off.

## 12. Documentation changes

- `docs/decisions.md`: replace the "No AI assistant" bullet; update the deferred list.
- `docs/architecture.md`: repository map (`lib/ai`), data model (`workspace_ai_settings`), core flow, "where to make a change"; narrow the non-goal.
- `docs/env.md`: the two variables and the deployment snapshot.
- `docs/runbook.md`: backup/restore needs `AI_ENC_KEY`; rotation requires re-entering keys.
- `docs/user-guide.md`: connecting a server and using the draft button.
- `.env.example`: the two variables.
- `README.md`: mention the feature if it lists product features.

## 13. File map

New:

```
db/schema/ai.ts
db/migrations/0008_workspace_ai_settings.sql (+ snapshot/journal)
lib/crypto/secret-box.ts
lib/ai/{constants,schemas,secret,url-policy,client,tasks,settings-service,service}.ts
app/actions/ai.ts
app/w/[ws]/settings/ai/{page,loading}.tsx
components/settings/ai-settings-form.tsx
components/ai/ai-assist-dialog.tsx
app/api/mock/ai/v1/chat/completions/route.ts
tests/ai/{url-policy,client,secret,settings,assist}.test.ts
tests/ai/mock-ai-server.ts
tests/factories/ai.ts
e2e/ai-settings.spec.ts
e2e/ai-assist.spec.ts
docs/ai-integration.md (this plan)
```

Modified: `lib/env.ts`, `lib/auth/crypto.ts`, `lib/logger.ts`, `lib/errors.ts`, `app/actions/_result.ts`, `components/wiki/editor-shell.tsx`, `components/issues/issue-view.tsx`, `lib/issues/view-data.ts`, `components/shell/workspace-shell.tsx`, `components/shell/shell-nav.ts`, `components/shell/app-shell.tsx`, `vitest.config.mts`, `.env.example`, `docs/{decisions,architecture,env,runbook,user-guide}.md`.

## Appendix A: URL validation matrix

`P` = `AI_ALLOW_PRIVATE_NETWORK`.

| Input                                           | P off  | P on   | Why                              |
| ----------------------------------------------- | ------ | ------ | -------------------------------- |
| `https://api.openai.com/v1`                     | ok     | ok     | public HTTPS                     |
| `https://example.test:8443/openai`              | ok     | ok     | public HTTPS, port and path kept |
| `http://api.openai.com/v1`                      | reject | reject | cleartext to the public internet |
| `http://localhost:11434/v1`                     | reject | ok     | loopback, needs the flag         |
| `http://127.0.0.1:8080/v1`                      | reject | ok     | loopback                         |
| `https://localhost:8443`                        | reject | ok     | private egress needs the flag    |
| `http://192.168.1.5:1234/v1`                    | reject | ok     | RFC1918                          |
| `https://10.0.0.10/v1`                          | reject | ok     | RFC1918                          |
| `http://[::1]:11434/v1`                         | reject | ok     | IPv6 loopback                    |
| `https://169.254.169.254/latest/meta-data`      | reject | reject | metadata                         |
| `http://metadata.google.internal`               | reject | reject | metadata hostname                |
| `http://[::ffff:169.254.169.254]/`              | reject | reject | IPv4-mapped metadata             |
| `https://100.100.100.200`                       | reject | reject | Alibaba metadata                 |
| `https://[fd00:ec2::254]`                       | reject | reject | AWS IMDSv6                       |
| `https://0.0.0.0`                               | reject | reject | unspecified                      |
| `http://0x7f.1`                                 | reject | ok     | normalised to 127.0.0.1          |
| `https://user:pass@example.test`                | reject | reject | userinfo                         |
| `https://example.test/v1?key=x`                 | reject | reject | query                            |
| `https://example.test/v1#x`                     | reject | reject | fragment                         |
| `https://example.test/v1/chat/completions`      | reject | reject | full endpoint                    |
| `ftp://example.test`                            | reject | reject | scheme                           |
| `file:///etc/passwd`                            | reject | reject | scheme                           |
| host resolving to `93.184.216.34`               | ok     | ok     | public                           |
| host resolving to `93.184.216.34` + `127.0.0.1` | reject | reject | any blocked address rejects      |
| host resolving to `169.254.169.254`             | reject | reject | metadata                         |

## Appendix B: Provider API shapes

Request (test connection uses `max_tokens: 1` and "Reply with OK"):

```json
{
  "model": "gpt-4o-mini",
  "messages": [
    { "role": "system", "content": "You draft issue descriptions…" },
    { "role": "user", "content": "Issue: ENG-42\nType: bug\n…" }
  ],
  "max_tokens": 700,
  "stream": false
}
```

Success: `{ "choices": [{ "message": { "content": "Steps to reproduce:\n1. …" } }] }`
Error: `{ "error": { "message": "invalid api key" } }` (read only to classify the status; never returned verbatim).

## Appendix C: Prompt sketches

Draft issue description:

- System: "You write concise issue descriptions for a software team. Use short paragraphs and '- ' bullets. Do not invent links, names, dates or acceptance criteria that the input does not imply. Return only the description text, no markdown fences."
- User: issue key, type, status, title, current description (truncated to 12 000 chars), optional instruction (500 chars).
- Output is untrusted: trimmed, capped, previewed, inserted as paragraphs.

Page summary (phase 5):

- System: "Summarise the page in at most five bullets, preserving decisions and open questions. Return only the summary."
- User: page title + plain text (truncated).

## Appendix D: Definition of done

- [ ] Owner can save a base URL, model and optional key; the key is encrypted and never returned.
- [ ] Test connection succeeds against the mock server and fails with clear messages for 401/404/429/5xx/timeout.
- [ ] Enable/disable is per workspace and hides entry points when off.
- [ ] Member can use an enabled AI draft on an editable issue; cannot configure.
- [ ] Outsider gets not found; member gets forbidden for configuration.
- [ ] Metadata/link-local/redirect/rebinding attempts are blocked by tests.
- [ ] The key never appears in a response, audit row, error or log in the test suite.
- [ ] No prompt or completion is stored.
- [ ] Rate limits apply per user and per workspace.
- [ ] Docs (decisions, architecture, env, runbook, user guide) are updated.
