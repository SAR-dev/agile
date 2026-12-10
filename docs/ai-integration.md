# AI integration: bring your own AI server

Status: implemented, with end-to-end coverage for the core flows (AI settings, AI draft, language switching). Audience: maintainers and operators.

Revision: now includes full English and Japanese UI support (section 9), so the AI screens ship translated from day one. Items marked **Decided** were confirmed by the project owner; items marked **Proposed** are defaults chosen by this plan. The open questions were answered by the project owner on 2026-12-09 and are recorded at the end of section 12.

This document proposes a minimal, opt-in AI feature for the Jira + wiki app: each workspace can connect its own OpenAI-compatible AI server. No provider key is shipped by the project.

The same plan adds English (`en`) and Japanese (`ja`) support to the whole app with `next-intl`: pages, server action errors, emails and date formats. AI drafts are written in the language the requesting user has selected.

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
| UI languages     | **English and Japanese** for the whole app (pages, server errors, emails, dates) through `next-intl`, with no locale prefix in URLs. **Decided**.                                                   |
| Draft language   | The requesting user's UI language, resolved on the server. A client cannot choose it. **Decided**.                                                                                                  |
| Translated scope | Application text only. Issue and page content, comments and names that people type are never translated. **Proposed**.                                                                              |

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
- **No i18n exists today.** `app/layout.tsx` hardcodes `<html lang="en">`; about 236 TSX files under `app/` and `components/` contain literal English; `lib/format/date.ts` builds fixed `en-US` formatters; `emails/*` produce English subjects and bodies; and about 157 `ValidationError` / `ForbiddenError` / `NotFoundError` / `ConflictError` constructions carry English text that `runAction()` returns verbatim.
- `db/schema/identity.ts#userSettings` already stores a per-user `timezone`; it is the natural home for a `locale` column. `app/account/profile/profile-form.tsx` is where users already edit it.
- `next.config.ts` sets `cacheComponents: true`. Reading a per-request locale is dynamic, so the root layout needs care (section 9.2).
- `lib/search/service.ts` and `0002_search.sql` use the Postgres `simple` text search configuration, which does not segment Japanese (section 9.9).
- About 120 test lines read error messages; they move to asserting `code` and `key` as areas are localised.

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

The draft is written in the user's UI language (English or Japanese), shown in the dialog as a read-only "Output language" label. See 9.8.

Summarising a wiki page is the second capability, added later on the same plumbing.

### 3.3 Explicit non-goals for v1

- No chat assistant or conversation history.
- No embeddings, semantic search or vector database.
- No automatic triage, assignment or saving.
- No streaming, tool calling or agents.
- No multiple providers per workspace, personal keys, billing or token accounting.
- No background AI jobs in the worker.
- No AI on public pages.
- No languages beyond English and Japanese in v1, no per-workspace default language, and no AI translation of existing issues or pages.
- No Japanese full-text search tuning. UI localisation does not change how content is indexed (section 9.9).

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

Numbering: `0008_user_locale.sql` (section 9.3) lands first in phase L1, so this migration is `0009_workspace_ai_settings.sql`.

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

| Limit                              | Value                                     |
| ---------------------------------- | ----------------------------------------- |
| Test connection timeout            | 10 s                                      |
| Assist timeout                     | 45 s                                      |
| Response body cap                  | 1 MiB                                     |
| Max output tokens                  | draft: 700 (`en`) / 1 200 (`ja`); test: 1 |
| Title / instruction / current text | 300 / 500 / 12 000 chars                  |
| Model name                         | 1–200 chars, no control characters        |
| Base URL                           | ≤ 2048 chars                              |
| API key                            | 1–4096 chars, trimmed                     |

Japanese needs more tokens per character than English, so the draft output cap is per locale in `lib/ai/constants.ts` (`DRAFT_MAX_TOKENS = { en: 700, ja: 1200 }`). Character caps on input stay as listed; a long Japanese input that exceeds the model's context maps to the existing "content is too long" error.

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

| Path                                       | Responsibility                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| `lib/ai/constants.ts`                      | Timeouts, caps, rate-limit values, output tokens                         |
| `lib/ai/schemas.ts`                        | Zod for config and assist inputs                                         |
| `lib/ai/secret.ts`                         | `encryptAiKey` / `decryptAiKey` with `AI_ENC_KEY` + workspace AAD        |
| `lib/ai/url-policy.ts`                     | SSRF validation and IP classification                                    |
| `lib/ai/client.ts`                         | `chatCompletion()` and `testConnection()` over `node:https`/`http`       |
| `lib/ai/tasks.ts`                          | Prompt builders; take the output locale and add the language instruction |
| `lib/ai/settings-service.ts`               | Load (public vs internal), save, enable, disable, delete                 |
| `lib/ai/service.ts`                        | Assist orchestration                                                     |
| `app/actions/ai.ts`                        | Thin server actions using `runAction()`                                  |
| `components/settings/ai-settings-form.tsx` | Owner form, test button, masked key                                      |
| `components/ai/ai-assist-dialog.tsx`       | Shared preview/insert dialog                                             |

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

Assist: parse, `ai:use`, load the issue by key and require `issue:edit`, load enabled settings, check both rate limits, decrypt, build the prompt, call the provider, return `{ text }`. No database write, no event, no notification. The output language comes from the request locale on the server (`getLocale()`); the action input has no locale field, so a client cannot choose or spoof it.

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

`max_tokens` is 700 for English drafts and 1 200 for Japanese (6.3).

No `temperature` or `response_format` (local servers and reasoning models often reject them). Parsing is lenient: `content` may be a string or an array of `{ text }` parts; the result is trimmed, capped at 20 000 characters and rejected if empty.

### 7.4 Failure handling

Add a generic `UpstreamError` (code `upstream`) to `lib/errors.ts` and map it in `app/actions/_result.ts`.

| Situation                              | Code           | Key (`errors.ai.…`)       | English default                                                         |
| -------------------------------------- | -------------- | ------------------------- | ----------------------------------------------------------------------- |
| No/disabled config                     | `validation`   | `notEnabled`              | AI is not enabled for this workspace.                                   |
| Encryption not configured (production) | `validation`   | `encryptionNotConfigured` | AI key encryption is not configured on this server                      |
| Undecryptable key                      | `validation`   | `keyUndecryptable`        | The stored AI key cannot be decrypted. Enter it again.                  |
| 401/403                                | `validation`   | `rejectedCredentials`     | The AI server rejected the credentials. Check the API key.              |
| 404                                    | `validation`   | `notFound`                | The model or endpoint was not found. Check the base URL and model name. |
| 400 context length                     | `validation`   | `tooLong`                 | The content is too long for this model.                                 |
| 400 other                              | `validation`   | `badRequest`              | The AI server rejected the request. Check the model name.               |
| 429                                    | `rate_limited` | `rateLimited`             | The AI server is rate limiting requests. Try again later.               |
| 5xx                                    | `upstream`     | `unavailable`             | The AI server is unavailable. Try again later.                          |
| Network/DNS/TLS                        | `upstream`     | `unreachable`             | Could not reach the AI server.                                          |
| Timeout                                | `upstream`     | `timeout`                 | The AI server took too long to answer.                                  |
| Redirect (3xx)                         | `upstream`     | `redirected`              | The AI server redirected. Configure its final URL.                      |
| Malformed/oversized                    | `upstream`     | `badResponse`             | The AI server returned an unexpected response.                          |

Every message quoted elsewhere in this plan (5.3, 5.4, 6.2, 6.5, 8) is the English default of a catalog key. Code throws the key, never a literal string, and `runAction()` translates it into the request locale (9.5). URL-policy failures use `errors.ai.url.*` keys (one per rule in 6.1). Japanese text for these keys is in Appendix E.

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

Strings in this section are shown in English for readability. In code every one is a catalog key read with `getTranslations("ai")` or `useTranslations("ai")` (9.4), with Japanese text in Appendix E. Breadcrumbs, `PageHeader` text, sidebar labels, placeholders, `aria-label`s and toasts are all included.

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
- No color-only state; light theme only; run Biome, `tsc`, `pnpm build` and check 1280px and 390px in **both** `en` and `ja`.
- `<html lang>` follows the locale, so screen readers pronounce Japanese correctly; the dialog's "Output language" label is plain text, not an icon.
- No sentence is assembled from fragments; use ICU placeholders so Japanese word order works.

## 9. Internationalisation (English and Japanese)

### 9.1 Decisions

| Topic              | Decision                                                                                                                                         | Status       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Languages          | `en` (default and fallback) and `ja`.                                                                                                            | **Decided**  |
| Scope              | The whole app: every page and component, server action errors, validation messages, emails and digests, date and number formats.                 | **Decided**  |
| Library            | `next-intl`. It is a new dependency; the project owner approved it when this plan was written. Pin an exact version like the other dependencies. | **Decided**  |
| AI output language | The requesting user's UI language.                                                                                                               | **Decided**  |
| URLs               | No locale prefix. `/w/[ws]/…`, invite links, login links, notification links and the e2e suites do not change.                                   | **Proposed** |
| Locale source      | 1. the signed-in user's `user_settings.locale`; 2. the `NEXT_LOCALE` cookie; 3. best match of `Accept-Language`; 4. `en`.                        | **Decided**  |
| Storage            | `user_settings.locale text NULL` with `CHECK (locale IN ('en','ja'))`. Null means "follow the browser".                                          | **Proposed** |
| User content       | Never translated: issue titles and bodies, comments, page content, project, workspace and label names.                                           | **Proposed** |
| Brand              | "Agile" stays in Latin script in both languages; `app/manifest.ts` stays static.                                                                 | **Proposed** |
| Terminology        | A Japanese glossary aligned with Atlassian's Japanese terms (Appendix F), kept in `docs/glossary.md`.                                            | **Proposed** |

### 9.2 Architecture

`next-intl` is used **without** its routing layer. New files:

| Path                                   | Responsibility                                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `i18n/config.ts`                       | `locales = ["en", "ja"] as const`, `defaultLocale`, the `Locale` type, the cookie name.                               |
| `i18n/resolve.ts`                      | Pure `resolveLocale({ userLocale, cookie, acceptLanguage })`. No I/O, unit tested.                                    |
| `i18n/request.ts`                      | `getRequestConfig`: reads the session user, cookie and header, calls `resolveLocale`, loads `messages/<locale>.json`. |
| `i18n/migrated.json`                   | Directories already localised; the hardcoded-string ratchet (9.7) reads it.                                           |
| `messages/en.json`, `messages/ja.json` | ICU messages, namespaced by area. `en.json` is the source of truth for types.                                         |

Wiring:

- `next.config.ts` is wrapped with `createNextIntlPlugin("./i18n/request.ts")`.
- `app/layout.tsx` renders `<html lang={locale}>` and wraps children in `NextIntlClientProvider`. The static `metadata` becomes `generateMetadata()` with translated title and description.
- Server components use `getTranslations("ns")`; client components use `useTranslations("ns")`. Messages are typed from `en.json`, so a wrong key fails `tsc` (use the typed-messages mechanism of the installed `next-intl` version; check it with Context7 when implementing).
- The client provider receives only the namespaces its layout group needs (auth, workspace, admin). Start with everything, measure the bundle, then split if needed.

**`cacheComponents` is the main technical risk.** The locale is read from the session, a cookie and a header per request, which is dynamic. With `cacheComponents: true` that read must sit behind a `<Suspense>` boundary or the root layout must be restructured. Phase L1 starts with a spike and only exits when `pnpm build` passes with `cacheComponents` still on and the login page still renders its static shell. Authenticated pages are already per-user dynamic, so the cost falls mainly on login and error pages.

### 9.3 Data and user flow

- **Migration `0008_user_locale.sql`** adds `user_settings.locale` (above) and a nullable `invites.locale` (9.6), both with the same `CHECK`. `invites` lives in `db/schema/workspaces.ts`. This is a schema change, so it goes through the human migration review required by the golden rules.
- **Account → Profile** (`profile-form.tsx`) gets a **Language** select beside timezone, with each option written in its own language (`English`, `日本語`). Saving calls `updateLocaleAction`, writes the cookie, then refreshes the router.
- **Before sign-in** (login, invite, no-access, maintenance, error pages) a small toggle in the page footer writes only the cookie. After sign-in, a user with no stored locale adopts the cookie value once; a user with a stored locale wins and the cookie is rewritten to match.
- **Cookie**: `NEXT_LOCALE`, `Path=/`, `SameSite=Lax`, one year, not `HttpOnly` (the toggle sets it client-side). It holds no secret and is validated against the allowlist on every read.
- **System admin screens** follow the admin's own locale. Announcements are free text written by admins and stay as written; they get no Japanese variant in v1 (decided).

### 9.4 Message conventions

- Namespaces by area: `common`, `nav`, `auth`, `account`, `settings`, `workspace`, `issues`, `boards`, `sprints`, `wiki`, `search`, `notifications`, `admin`, `import`, `ai`, `enums`, `emails`, `errors`.
- Keys are semantic camelCase paths (`issues.create.submit`), not copies of the English text. No dynamic keys from user data; keys come from closed unions so `tsc` checks them.
- No string concatenation. Use ICU placeholders and plurals: `{count, plural, one {# issue} other {# issues}}`. Japanese has only `other`, so its message is simply `{count}件の課題`. Use `t.rich` for links or bold inside a sentence.
- Domain labels (issue type, status category, priority, roles, sprint state, notification kind, wiki access level) live in `enums.*`, keyed by the database value, behind one helper so components never switch on English strings. Names a workspace defines itself (custom statuses, labels, projects) display as typed.
- In scope: `aria-label`, `title`, `placeholder`, `alt`, toasts, empty states, confirmation dialogs, `<title>`, TipTap placeholder and toolbar tooltips, and the `notificationVerb` text.
- **Dates and numbers** go through `useFormatter` / `getFormatter` or `lib/format/date.ts`, whose formatters take a locale per call instead of module-level `en-US` constants (`Dec 7` becomes `12月7日`). The UTC behaviour is unchanged by this plan. Applying `user_settings.timezone` is a separate PR (decided).
- **Japanese typography.** IBM Plex has no Japanese glyphs, so `globals.css` appends a system CJK stack: `"IBM Plex Sans", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Noto Sans JP", Meiryo, sans-serif`. No Japanese web font is bundled; the app self-hosts its fonts and a full Japanese font is megabytes, and adding a subset package would need separate approval. Add `:lang(ja)` rules: looser body line height, `word-break: auto-phrase` where supported, `overflow-wrap: anywhere`. Uppercase and letter-spacing utilities must not apply under `:lang(ja)`. Record this in the `design-system` skill.

### 9.5 Server errors and action results

Today an error's English `message` is returned verbatim by `runAction()`. The plan:

- Error classes in `lib/errors.ts` accept either a plain string (legacy) or `{ key, values? }`:

  ```ts
  throw new ValidationError({ key: "ai.notEnabled" });
  throw new RateLimitError({ key: "ai.rateLimited" });
  throw new ValidationError("A legacy plain message still works");
  ```

- For keyed errors `message` is set to the English catalog text, so logs, the CLI, the worker and unit tests still see English. The error also keeps `key` and `values`.
- `runAction()` resolves `key` with `getTranslations("errors")` in the request locale and returns the translated message. Without a key it returns `message` as today, so call sites migrate one area at a time. The `ActionResult` failure also carries `key` for programmatic handling.
- Zod issues are mapped by issue code to `errors.validation.*` inside `runAction()`, and custom schema messages become keys. This avoids process-wide Zod locale settings, which are unsafe under concurrent requests. "Invalid input" and "Something went wrong" become `errors.invalidInput` and `errors.internal`.
- Not translated: logs, `admin_audit.detail`, CLI output, provider error bodies, and machine fields.
- About 157 throw sites move over during L2 and L3, area by area, together with their tests.

### 9.6 Emails and background jobs

- Each builder in `emails/*` takes a `locale` and builds text with `createTranslator({ locale, messages, namespace })`, which needs no request, so it also works in jobs. Both the plain-text and HTML parts are translated. Confirm in L4 that the worker path can import the email module and the JSON catalogs.
- Recipient locale: the recipient's `user_settings.locale` for digests, notification emails and verification emails. The sign-in code email uses the request locale (cookie or `Accept-Language`), because the person may be on a new device.
- Invites go to people without an account, so the invite stores the inviter's locale in `invites.locale`. When the invite is accepted, `user_settings.locale` starts from that value unless the person has already chosen one. **Decided.**
- Japanese emails use polite form (です・ます) and the greeting `{name}さん`. Digest counts use ICU plurals.

### 9.7 Guardrails against drift

- `scripts/check-i18n.ts` runs in Vitest and CI. It (a) checks that `ja.json` and `en.json` have identical keys and ICU placeholders, and (b) uses the TypeScript compiler API to scan `.tsx` files in directories listed in `i18n/migrated.json` for JSX text and for `aria-label`, `placeholder`, `title` and `alt` literals outside `t()`, with a small allowlist for identifiers such as `ENG-42`.
- `migrated.json` only grows. At the end of L3 it covers all of `app/` and `components/`, and the script then checks everything.
- Every PR that adds or changes a visible string updates both catalogs; reviewers reject one-sided changes.
- First-pass Japanese is machine-assisted, with no human reviewer gate for now (decided). A later review pass can correct wording without blocking the phases.

### 9.8 AI and Japanese

- The Settings → AI page, the draft dialog, accessibility labels and every AI error come from the `ai` and `errors.ai` namespaces in both languages (Appendix E).
- `buildIssueDraftPrompt({ ..., outputLocale })` appends a language line to the system prompt (Appendix C). The system prompt itself stays in English, which models follow most reliably. The language line says to follow an explicit language request in the user's instruction if there is one.
- The locale is read on the server with `getLocale()` and is not part of the action input.
- A user whose UI is English but whose issue is written in Japanese still gets an English draft, unless they ask otherwise in the instruction field. The dialog shows "Output language: English" (or `日本語`) so this is never a surprise.
- Token caps are per locale (6.3). The page summary in phase 5 uses the same mechanism.
- Inserted text is split into paragraphs on blank lines; Japanese full-width punctuation is left as is, and `・` bullets are plain text. The prompt asks for `- ` bullets in both languages.

### 9.9 Japanese content and search (not in scope)

Search indexes text with `to_tsvector('simple', …)` and queries with `to_tsquery('simple', …)`. A run of Japanese characters without spaces or punctuation becomes one token, so searching for a word inside a Japanese sentence usually finds nothing. Translating the UI does not fix this, and Japanese users will notice. `pg_trgm` is already installed (`0000_extensions.sql`), so a later change could add a trigram or `ILIKE` fallback, or `pg_bigm`. Implemented after L3 with `pg_trgm`: the search service falls back to `ILIKE` on title and body, backed by trigram GIN indexes, so Japanese substrings match without a new extension or search service.

## 10. Tests

The project tests against a real Postgres; no query results are mocked. Only the provider gets a local mock HTTP server.

### 10.1 Unit tests

- `tests/ai/url-policy.test.ts` (injected resolver): the matrix in Appendix A in both modes; mixed public/private resolution rejected; metadata rejected in both modes; normalisation (trailing slash/dot, IPv6 brackets, `0x7f.1`, userinfo/query/fragment, `/chat/completions` suffix); the resolver is called once and its address returned for pinning.
- `tests/ai/client.test.ts` against `tests/ai/mock-ai-server.ts` (`node:http`, port 0): string and array content; exact request shape; Authorization present/absent; 401/403/404/400/429/500 mapping; delayed response → timeout; 302 → error with exactly one request; oversized body → error; invalid JSON → upstream error; the key never appears in error messages.
- `tests/ai/secret.test.ts`: round-trip, three-part ciphertext, wrong key and wrong AAD fail, and the auth helpers still round-trip with `TOTP_ENC_KEY`.

### 10.2 Integration tests

- `tests/ai/settings.test.ts` (five-case pattern): unauthenticated; outsider/other workspace → `NotFoundError`, no row; member → `ForbiddenError`, no change; owner CRUD; system admin manages another workspace and writes `admin_audit`; invalid input; key semantics (keep/replace/clear); stale `expectedUpdatedAt` → `ConflictError`; ciphertext at rest; DTO and audit detail never contain the key.
- `tests/ai/assist.test.ts`: the mock server records the system prompt: a `ja` user gets the Japanese language line and the `ja` token cap, an `en` user the English line; a locale in the action input is ignored; disabled config → validation, no provider request; enabled + member → text, no issue update or event; other workspace issue → `NotFoundError`; rate limit; provider error mapping; captured log has no prompt, completion or key.
- `tests/factories/ai.ts` creates settings through the real encryption helper.

### 10.3 End-to-end tests

- `e2e/ai-settings.spec.ts`: owner saves a URL pointing at an in-app mock AI endpoint, model and key; sees the masked key; test connection succeeds; enable persists after reload; a member sees read-only fields and no key.
- `e2e/ai-assist.spec.ts`: with AI enabled, create an issue, generate a draft against the mock endpoint, insert, save, reload, and see the text in the description.
- Mock provider: `app/api/mock/ai/v1/chat/completions` returning a canned OpenAI-shaped completion. The e2e base URL is loopback, so the app runs with `AI_ALLOW_PRIVATE_NETWORK=1`.
- `vitest.config.mts` sets `AI_ALLOW_PRIVATE_NETWORK=1` for integration tests; CI's e2e job and local `.env` set it for the app process.

### 10.4 Security tests

- SSRF: every blocked address is rejected and a spy proves no HTTP request was made, with the private flag on and off.
- Redirect: the mock returns 302 to a second local server; the second server sees nothing.
- Key handling: grep action results, errors and logs for the plaintext key; assert the DB holds ciphertext.
- Body cap: a 5 MiB response is aborted.
- Cross-tenant: a member of workspace B cannot use workspace A's settings or issue.

### 10.5 Localisation tests

- `tests/i18n/resolve.test.ts` (pure function): source order (user setting, cookie, `Accept-Language`, `en`); `ja-JP,ja;q=0.9,en;q=0.8` resolves to `ja`; `fr` resolves to `en`; an invalid cookie value is ignored.
- `tests/i18n/catalog.test.ts`: `ja.json` has exactly the key set of `en.json`; ICU placeholders match per key; every message parses; no empty values; plural categories are valid for the locale (`ja` has only `other`).
- `tests/i18n/hardcoded.test.ts`: the ratchet from 9.7. Migrated directories contain no JSX text or `aria-label` / `placeholder` / `title` / `alt` literals outside `t()`.
- `tests/i18n/errors.test.ts`: `runAction()` returns the Japanese message for a keyed error when the locale is `ja`, the English default when the locale is `en`, falls back to `message` for a legacy un-keyed error, maps Zod issues to `errors.validation.*`, and never puts a key or value that came from the client into a message key.
- `tests/i18n/emails.test.ts`: every builder renders in `en` and `ja` with a non-empty subject, both text and HTML variants translated, and no leaked `{placeholder}` or `emails.` key.
- `tests/i18n/format.test.ts`: `formatDate` / `formatDateTime` give `Dec 7` and `12月7日` style output per locale and keep the `—` fallback.
- `tests/preferences/locale.test.ts` (five-case pattern): a user can change only their own locale; `fr` is rejected; null means "follow the browser"; the stored value wins over the cookie.
- `e2e/i18n.spec.ts`: switch language on Account → Profile, reload, still Japanese; the pre-auth toggle on the login page; `<html lang="ja">`; Settings → AI renders in Japanese; the AI draft flow in Japanese against the mock endpoint. Screenshots at 1280px and 390px.
- Existing e2e specs select English text. `playwright.config.ts` pins them to `en` (`locale: "en-US"` and a `NEXT_LOCALE=en` cookie), so they keep passing unchanged; new specs use roles and test ids.
- CI and local screenshot runs need a CJK font (for example `fonts-noto-cjk`), or Japanese renders as empty boxes.

### 10.6 Commands

```bash
pnpm test tests/ai tests/i18n
pnpm e2e -- ai i18n
pnpm tsx scripts/check-i18n.ts
pnpm biome check .
pnpm tsc --noEmit
pnpm build
```

## 11. Phases

Localisation phases are labelled **L1–L4** and AI phases keep their numbers. Suggested order: 0 → L1 → L2 → 1 → 2 → 3 → 4 → L3 → L4 → 5 → 6. AI phases 1 and 3 are backend-only and may start in parallel with L1. AI phases 2, 4 and 5 add UI and require L1; phase 2 and later throw keyed errors, so they also require L2. The AI screens are written in both languages from the start, so they never need a second pass.

| Phase        | PR                                                                                            | Delivers                                                                                                                                                                                                                                                                                                                                          | Exit criteria                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0            | `docs(ai): record BYO AI server and en/ja decisions`                                          | Rewrite the AI bullet in `docs/decisions.md`, add the i18n decision, update `docs/architecture.md`, add this document, env rows, Japanese glossary                                                                                                                                                                                                | Docs reviewed; `AI_ENC_KEY`/flag documented; `next-intl` approval recorded                                                                        |
| L1           | `feat(i18n): add next-intl foundation and language switcher`                                  | Dependency, `i18n/*`, plugin, layout `lang` + provider, skeleton `messages/{en,ja}.json` (`common`, `nav`), migration `0008` (`user_settings.locale`, `invites.locale`), `updateLocaleAction`, Profile language select, pre-auth toggle, Japanese font stack, per-locale `lib/format/date.ts`, `scripts/check-i18n.ts`, resolve and catalog tests | `pnpm build` passes with `cacheComponents`; language switch persists; `<html lang>` correct; parity test green; existing e2e green pinned to `en` |
| L2           | `feat(i18n): localise shell, auth, account, settings and errors`                              | Keyed errors and `runAction()` translation, Zod mapping, shell and nav, login/invite/no-access/maintenance/error/not-found, account pages, workspace settings (General, Members, Invites, Storage)                                                                                                                                                | Those directories are in `migrated.json` with no literals; error tests assert `code`/`key`; Japanese screenshots at 1280px and 390px reviewed     |
| 1            | `feat(crypto): add keyed secret box for AI credentials`                                       | `lib/crypto/secret-box.ts`, auth delegation, `lib/ai/secret.ts`, env + logger redaction, tests                                                                                                                                                                                                                                                    | Round-trip with both keys; old TOTP format works; wrong key/AAD fails; no plaintext in logs                                                       |
| 2            | `feat(db): add workspace AI settings`                                                         | Schema, migration `0009` + trigger, factory, settings service, actions, Settings → AI page + nav + form (en and ja strings), audit                                                                                                                                                                                                                | Owner CRUD; member read-only; outsider not found; key encrypted and never in the DTO/audit; page complete in both languages                       |
| 3            | `feat(ai): add SSRF-safe OpenAI-compatible client`                                            | `url-policy`, `client`, `UpstreamError`, test action, Test connection UI, rate limits, keyed errors                                                                                                                                                                                                                                               | URL matrix and mock tests pass; metadata blocked in both modes; no redirects; key never in errors/logs                                            |
| 4            | `feat(issues): draft descriptions with the workspace AI server`                               | `tasks` with output locale, assist service/action, editor AI prop, dialog with "Output language" label, `aiEnabled`, per-locale token cap                                                                                                                                                                                                         | E2E happy path in `en` and `ja`; disabled/permission/error cases; preview only; no prompt stored; client-supplied locale ignored                  |
| L3           | `feat(i18n): localise issues, boards, sprints, wiki, search, notifications, admin and import` | All remaining `app/` and `components/`, `enums.*`, TipTap UI text. Split into several PRs by area (issues, boards and sprints, wiki, search and notifications, admin and import)                                                                                                                                                                  | `migrated.json` covers all of `app/` and `components/`; parity green; a Japanese e2e smoke test per area                                          |
| L4           | `feat(i18n): localise emails and digests`                                                     | `emails/*` take a locale, recipient locale lookup, invite locale, digest job                                                                                                                                                                                                                                                                      | Email tests pass in both languages; the digest job sends in each recipient's locale                                                               |
| 5            | `feat(wiki): summarise pages with the workspace AI server`                                    | Page summary task, wiki entry point, space access tests, docs, final security review                                                                                                                                                                                                                                                              | `page:edit` matrix enforced; no cross-space leak; full suite green                                                                                |
| 6 (optional) | later                                                                                         | Streaming, persisted test status, usage counters, multiple providers, Japanese search                                                                                                                                                                                                                                                             | Only if users ask                                                                                                                                 |

L3 is the bulk of the work (roughly 200 files). Keep each PR to one area so reviews stay readable.

## 12. Risks and open questions

- **DNS pinning in Node** is the trickiest code; keep the policy pure and test that `lookup` is used.
- **Provider quirks** are handled by sending only `model`, `messages`, `max_tokens`, `stream` and parsing leniently.
- **Cost abuse**: rate limits and `max_tokens` are the v1 answer; token accounting is out of scope.
- **Key rotation**: losing `AI_ENC_KEY` makes stored keys unreadable; a re-encryption CLI is a later item.
- **Private-network flag in multi-tenant deployments** must stay off.
- **Should members see the full base URL?** Recommended yes (transparency about where content goes).
- **Should a successful test be required before enabling?** V1 allows enabling without a test; the UI marks "Not tested".
- **Streaming** is deferred until latency complaints.
- **Global kill switch**: not added; operators can disable rows or leave the private flag off.
- **`cacheComponents` and a per-request locale.** Spike first in L1; the phase does not exit until the build passes with it on (9.2).
- **Translation volume and quality.** About 236 files and a few thousand strings. Machine-assisted drafts are used for now; a later human review can correct wording.
- **Test churn.** About 120 test lines read English messages. They move to `code` and `key` as each area is localised.
- **Layout.** Japanese changes line breaks and button widths, and English-only `truncate`, uppercase and letter-spacing styles can misbehave. Check 1280px and 390px in both languages.
- **Fonts.** Fallback CJK fonts differ per OS, and a CI runner or Docker image without CJK fonts renders boxes in screenshots and e2e artefacts. Install `fonts-noto-cjk` there.
- **Japanese search** does not work well for Japanese sentences (9.9). Visible to Japanese users; separate follow-up.
- **Tokens.** Japanese costs more tokens per character, hence the per-locale `max_tokens` (6.3). Very long Japanese inputs can still hit a model's context limit.
- **Supply chain.** `next-intl` is a new runtime dependency. Pin an exact version and review its lockfile changes.
- **Language mismatch.** A draft follows the UI language, not the issue's language. The read-only "Output language" label and the instruction field are the mitigation.
- **Catalog drift.** Prevented by the parity test and the ratchet, not by convention.

Questions resolved by the project owner on 2026-12-09:

- **Who reviews the Japanese strings?** Machine-assisted for now; no human reviewer gate. A later review pass can correct wording.
- Invites carry a locale (`invites.locale`): **yes**.
- System-admin announcements get an optional Japanese text: **not in v1**.
- A workspace owner can set a default language for new members: **not in v1**.
- The new date formatters also apply `user_settings.timezone`: **separate PR**.
- Default for a new user with no preference: **the browser language, then `en`**.
- Japanese search (9.9): **after L3, based on feedback**.

No answer changed during implementation: the decisions above still match the shipped behaviour.

## 13. Documentation changes

- `docs/decisions.md`: replace the "No AI assistant" bullet; update the deferred list.
- `docs/architecture.md`: repository map (`lib/ai`), data model (`workspace_ai_settings`), core flow, "where to make a change"; narrow the non-goal.
- `docs/env.md`: the two variables and the deployment snapshot.
- `docs/runbook.md`: backup/restore needs `AI_ENC_KEY`; rotation requires re-entering keys.
- `docs/user-guide.md`: connecting a server and using the draft button.
- `.env.example`: the two variables.
- `README.md`: mention the feature if it lists product features.
- `docs/decisions.md`: add "Languages: English and Japanese through `next-intl`; no URL locale prefix; user content is never translated".
- `docs/architecture.md`: the i18n layer in the request lifecycle, the repository map (`i18n/`, `messages/`), `user_settings.locale`, and how keyed errors reach the client.
- `docs/i18n.md` (new, short): how to add a string, key naming, ICU plural examples, the glossary, how to run the checks, how to add a third language later.
- `docs/glossary.md`: a Japanese term for every entry (Appendix F).
- `docs/ui-checklist.md`: check both languages at 1280px and 390px, and CJK fonts.
- `docs/user-guide.md`: changing the language, in addition to the AI draft instructions.
- `docs/env.md`: state that i18n adds no environment variables.
- `docs/runbook.md`: CJK fonts for screenshot and CI runs.
- `CLAUDE.md` / `AGENTS.md`: a golden rule "every visible string goes through `next-intl`; update `en` and `ja` together", and a docs-map line for `docs/i18n.md`. Also update the `design-system` and `project-conventions` skills.

## 14. File map

New:

```
db/schema/ai.ts
db/migrations/0008_user_locale.sql (+ snapshot/journal)
db/migrations/0009_workspace_ai_settings.sql (+ snapshot/journal)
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
docs/i18n.md
i18n/{config,resolve,request}.ts
i18n/migrated.json
messages/{en,ja}.json
components/system/language-switcher.tsx
scripts/check-i18n.ts
tests/i18n/{resolve,catalog,hardcoded,errors,emails,format}.test.ts
tests/preferences/locale.test.ts
e2e/i18n.spec.ts
```

Modified: `lib/env.ts`, `lib/auth/crypto.ts`, `lib/logger.ts`, `lib/errors.ts`, `app/actions/_result.ts`, `components/wiki/editor-shell.tsx`, `components/issues/issue-view.tsx`, `lib/issues/view-data.ts`, `components/shell/workspace-shell.tsx`, `components/shell/shell-nav.ts`, `components/shell/app-shell.tsx`, `vitest.config.mts`, `.env.example`, `docs/{decisions,architecture,env,runbook,user-guide}.md`.

Modified for localisation: `package.json` and `pnpm-lock.yaml` (`next-intl`), `next.config.ts`, `app/layout.tsx`, `app/globals.css`, `db/schema/identity.ts`, `db/schema/workspaces.ts` (`invites.locale`), `lib/preferences/service.ts`, `app/actions/preferences.ts`, `app/account/profile/profile-form.tsx`, `lib/format/date.ts`, `lib/errors.ts`, `app/actions/_result.ts`, `lib/action-result.ts`, `lib/email.ts`, `lib/notifications/{digest,bus}.ts`, `emails/*`, `playwright.config.ts`, `CLAUDE.md`, and almost every file under `app/` and `components/` that contains visible text.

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
- Language line, appended to the system prompt from the request locale:
  - `en`: "Write the description in English."
  - `ja`: "Write the description in Japanese (日本語), in polite style (です・ます調). Use '- ' for bullets."
  - Both: "If the instruction explicitly asks for another language, follow it."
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
- [ ] The whole app renders in English and Japanese; switching language persists for the user and works before sign-in.
- [ ] `ja.json` and `en.json` have identical keys and placeholders, and the hardcoded-string check covers all of `app/` and `components/`.
- [ ] Server errors, validation messages and emails are translated; logs, audit rows and CLI output stay English.
- [ ] AI drafts follow the user's UI language, the client cannot override it, and Japanese uses its own token cap.
- [ ] Layouts checked at 1280px and 390px in both languages, with CJK fonts installed in CI.

## Appendix E: Catalog starter for the AI namespaces

English is the source of truth; Japanese text is a machine-assisted first draft that a later review can refine.

| Key                                 | English                                                                 | Japanese                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `ai.settings.title`                 | AI                                                                      | AI                                                                                  |
| `ai.settings.subtitle`              | Bring your own OpenAI-compatible server                                 | OpenAI互換のAIサーバーを接続します                                                  |
| `ai.settings.baseUrl`               | Base URL                                                                | ベースURL                                                                           |
| `ai.settings.model`                 | Model                                                                   | モデル                                                                              |
| `ai.settings.apiKey`                | API key                                                                 | APIキー                                                                             |
| `ai.settings.keepKeyHint`           | Leave empty to keep the saved key                                       | 空欄のままにすると保存済みのキーを保持します                                        |
| `ai.settings.enabled`               | Enabled                                                                 | 有効                                                                                |
| `ai.settings.test`                  | Test connection                                                         | 接続をテスト                                                                        |
| `ai.settings.save`                  | Save changes                                                            | 変更を保存                                                                          |
| `ai.settings.remove`                | Remove configuration                                                    | 設定を削除                                                                          |
| `ai.settings.privacyNote`           | Issue and page content is sent to your AI server.                       | 課題やページの内容は、設定したAIサーバーに送信されます。                            |
| `ai.draft.button`                   | AI draft                                                                | AI下書き                                                                            |
| `ai.draft.generate`                 | Generate draft                                                          | 下書きを生成                                                                        |
| `ai.draft.outputLanguage`           | Output language: {language}                                             | 出力言語: {language}                                                                |
| `ai.draft.insertBelow`              | Insert below                                                            | 下に挿入                                                                            |
| `ai.draft.replace`                  | Replace description                                                     | 説明を置き換える                                                                    |
| `ai.draft.discard`                  | Discard                                                                 | 破棄                                                                                |
| `issues.count`                      | {count, plural, one {# issue} other {# issues}}                         | {count}件の課題                                                                     |
| `errors.ai.notEnabled`              | AI is not enabled for this workspace.                                   | このワークスペースではAIが有効になっていません。                                    |
| `errors.ai.encryptionNotConfigured` | AI key encryption is not configured on this server                      | このサーバーではAIキーの暗号化が設定されていません。                                |
| `errors.ai.keyUndecryptable`        | The stored AI key cannot be decrypted. Enter it again.                  | 保存されているAIキーを復号できません。もう一度入力してください。                    |
| `errors.ai.rejectedCredentials`     | The AI server rejected the credentials. Check the API key.              | AIサーバーが認証情報を拒否しました。APIキーを確認してください。                     |
| `errors.ai.notFound`                | The model or endpoint was not found. Check the base URL and model name. | モデルまたはエンドポイントが見つかりません。ベースURLとモデル名を確認してください。 |
| `errors.ai.tooLong`                 | The content is too long for this model.                                 | 内容がこのモデルには長すぎます。                                                    |
| `errors.ai.badRequest`              | The AI server rejected the request. Check the model name.               | AIサーバーがリクエストを拒否しました。モデル名を確認してください。                  |
| `errors.ai.rateLimited`             | The AI server is rate limiting requests. Try again later.               | AIサーバーがリクエストを制限しています。しばらくしてからもう一度お試しください。    |
| `errors.ai.unavailable`             | The AI server is unavailable. Try again later.                          | AIサーバーを利用できません。しばらくしてからもう一度お試しください。                |
| `errors.ai.unreachable`             | Could not reach the AI server.                                          | AIサーバーに接続できませんでした。                                                  |
| `errors.ai.timeout`                 | The AI server took too long to answer.                                  | AIサーバーの応答に時間がかかりすぎました。                                          |
| `errors.ai.redirected`              | The AI server redirected. Configure its final URL.                      | AIサーバーがリダイレクトしました。最終的なURLを設定してください。                   |
| `errors.ai.badResponse`             | The AI server returned an unexpected response.                          | AIサーバーから予期しない応答が返されました。                                        |

## Appendix F: Japanese glossary

Aligned with Atlassian's Japanese terms so people migrating from Jira and Confluence recognise them. A later Japanese review can refine the list, which also lives in `docs/glossary.md`.

| English        | Japanese             | English                   | Japanese         |
| -------------- | -------------------- | ------------------------- | ---------------- |
| Workspace      | ワークスペース       | Wiki                      | Wiki             |
| Project        | プロジェクト         | Space                     | スペース         |
| Issue          | 課題                 | Page                      | ページ           |
| Epic           | エピック             | Page version              | ページの版       |
| Subtask        | サブタスク           | Draft                     | 下書き           |
| Board          | ボード               | Publish                   | 公開             |
| Backlog        | バックログ           | Invitation                | 招待             |
| Sprint         | スプリント           | Member                    | メンバー         |
| Burndown chart | バーンダウンチャート | Owner                     | オーナー         |
| Watcher        | ウォッチャー         | System admin              | システム管理者   |
| Label          | ラベル               | Sign-in code              | サインインコード |
| Assignee       | 担当者               | Magic link                | マジックリンク   |
| Reporter       | 報告者               | Two-factor authentication | 二要素認証       |
| Status         | ステータス           | Comment                   | コメント         |
| Priority       | 優先度               | Attachment                | 添付ファイル     |
| Notification   | 通知                 | API key                   | APIキー          |
