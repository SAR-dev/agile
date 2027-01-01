import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { projects } from "./projects";
import { tickets } from "./tickets";
import { workspaces } from "./workspaces";

/**
 * Personal API tokens (roadmap Phase 7). Only the SHA-256 hash of the token is
 * stored; the plaintext is shown once at creation. Tokens are scoped to one
 * workspace and to `read`/`write` scopes enforced inside `can()`.
 */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** First characters of the token, for display only (never enough to authenticate). */
    tokenPrefix: text("token_prefix").notNull(),
    scopes: text("scopes").array().notNull().default(["read"]),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Optional expiry (F12); null means no expiry for legacy/manual rows. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("api_tokens_workspace_idx").on(t.workspaceId), index("api_tokens_revoked_last_used_idx").on(t.revokedAt, t.lastUsedAt)],
);

/** Outgoing webhooks (roadmap Phase 8): one endpoint + event list per subscription. */
export const webhookSubscriptions = pgTable(
  "webhook_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** Event names this subscription receives (`ticket.created`, …, or `*`). */
    events: text("events").array().notNull().default(["*"]),
    /** HMAC-SHA256 signing secret, encrypted at rest (AES-256-GCM, `iv.tag.ct`). */
    secret: text("secret").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("webhook_subscriptions_workspace_idx").on(t.workspaceId)],
);

/** One delivery attempt ledger per webhook event per subscription. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => webhookSubscriptions.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastStatusCode: integer("last_status_code"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("webhook_deliveries_created_idx").on(t.createdAt),
    index("webhook_deliveries_subscription_idx").on(t.subscriptionId),
    index("webhook_deliveries_workspace_idx").on(t.workspaceId),
    index("webhook_deliveries_status_created_idx").on(t.status, t.createdAt),
    check("webhook_deliveries_status_check", sql`${t.status} IN ('pending', 'delivered', 'failed')`),
    check("webhook_deliveries_payload_object_check", sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
);

/**
 * External dev objects linked to tickets (G1): branches, PRs/MRs, commits and
 * deployments reported by inbound webhooks (G2) or auto-linked by ticket key
 * (G3). `external_id` is the provider-native identity (id or URL); the
 * unique triple makes redeliveries idempotent upserts.
 */
export const ticketDevLinks = pgTable(
  "ticket_dev_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    kind: text("kind").notNull(),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    url: text("url"),
    state: text("state").notNull().default("unknown"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /** Unlinked by a person; the row stays so later deliveries do not link it again. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
    /** Two-way sync: when the "linked to <ticket>" comment was posted on this PR/MR (once only). */
    syncCommentedAt: timestamp("sync_commented_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ticket_dev_links_provider_external_ticket_uq").on(t.provider, t.externalId, t.ticketId),
    // Gitea and Forgejo stay listed: links made before their support was removed are kept.
    check("ticket_dev_links_provider_check", sql`${t.provider} IN ('github', 'gitlab', 'gitea', 'forgejo', 'generic')`),
    check("ticket_dev_links_kind_check", sql`${t.kind} IN ('branch', 'pr', 'mr', 'commit', 'deployment')`),
    check(
      "ticket_dev_links_state_check",
      sql`${t.state} IN ('open', 'draft', 'merged', 'closed', 'active', 'failed', 'success', 'unknown')`,
    ),
    index("ticket_dev_links_ticket_seen_idx").on(t.ticketId, t.lastSeenAt.desc()),
    index("ticket_dev_links_workspace_idx").on(t.workspaceId),
  ],
);

/**
 * Inbound integration endpoints (G2): one row per provider webhook a
 * workspace subscribes to. The secret is encrypted at rest (same box as
 * outbound signing secrets); deliveries are verified against it by trying
 * each enabled endpoint of the provider — the URL carries no workspace or
 * secret itself. `generic` endpoints arrive with G9.
 */
export const integrationEndpoints = pgTable(
  "integration_endpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    /** HMAC/token secret, encrypted at rest (AES-256-GCM, `iv.tag.ct`). */
    secret: text("secret").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("integration_endpoints_workspace_provider_idx").on(t.workspaceId, t.provider),
    check("integration_endpoints_provider_check", sql`${t.provider} IN ('github', 'gitlab', 'generic')`),
  ],
);

/**
 * Two-way Git sync connections (Phase 5). GitHub uses one server-wide App
 * (credentials in the environment); the row only carries the installation id
 * granted to this workspace. GitLab connections carry a project/group access
 * token plus the instance base URL. Tokens are encrypted at rest.
 */
export const gitConnections = pgTable(
  "git_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    /** API base: `https://api.github.com` (or Enterprise `/api/v3`) for GitHub; instance URL for GitLab. */
    baseUrl: text("base_url").notNull(),
    /** GitHub App installation id for this workspace; null for GitLab. */
    installationId: text("installation_id"),
    /** Project/group access token, encrypted at rest (AES-256-GCM); null for GitHub App connections. */
    encryptedToken: text("encrypted_token"),
    enabled: boolean("enabled").notNull().default(true),
    lastBackfilledAt: timestamp("last_backfilled_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("git_connections_workspace_provider_idx").on(t.workspaceId, t.provider),
    check("git_connections_provider_check", sql`${t.provider} IN ('github', 'gitlab')`),
    check(
      "git_connections_credentials_check",
      sql`(${t.provider} = 'github' AND ${t.installationId} IS NOT NULL AND ${t.encryptedToken} IS NULL) OR (${t.provider} = 'gitlab' AND ${t.installationId} IS NULL AND ${t.encryptedToken} IS NOT NULL)`,
    ),
  ],
);

/** Repository → project mapping for two-way sync (branch create, PR comments, backfill). */
export const projectRepositories = pgTable(
  "project_repositories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => gitConnections.id, { onDelete: "cascade" }),
    /** `owner/repo` for GitHub, full project path for GitLab. */
    repoFullName: text("repo_full_name").notNull(),
    defaultBranch: text("default_branch"),
    enabled: boolean("enabled").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("project_repositories_connection_repo_uq").on(t.connectionId, t.repoFullName),
    index("project_repositories_project_idx").on(t.projectId),
    index("project_repositories_workspace_idx").on(t.workspaceId),
    check("project_repositories_repo_name_check", sql`char_length(trim(${t.repoFullName})) between 1 and 300`),
  ],
);

/** One row per accepted inbound delivery id per endpoint (G2 dedupe). */
export const webhookReceipts = pgTable(
  "webhook_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => integrationEndpoints.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("webhook_receipts_endpoint_external_uq").on(t.endpointId, t.externalId)],
);

/** The last few verified deliveries per endpoint, so owners can see what arrived and what failed. */
export const integrationDeliveries = pgTable(
  "integration_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => integrationEndpoints.id, { onDelete: "cascade" }),
    event: text("event"),
    outcome: text("outcome").notNull(),
    note: text("note"),
    /** The mapped repository this delivery came from; null when it matches no mapping. */
    repoFullName: text("repo_full_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("integration_deliveries_endpoint_created_idx").on(t.endpointId, t.createdAt.desc())],
);

/** Workspace automations (roadmap Phase 8): trigger + JSON conditions/actions, evaluated in the service layer. */
export const automationRules = pgTable(
  "automation_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Where the rule runs; null means the whole workspace. */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    trigger: text("trigger").notNull(),
    conditions: jsonb("conditions").$type<Record<string, unknown>[]>().notNull().default([]),
    actions: jsonb("actions").$type<Record<string, unknown>[]>().notNull().default([]),
    enabled: boolean("enabled").notNull().default(true),
    /** Schedule-trigger bookkeeping (B4): last claimed run and the next due run date (UTC midnight). */
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    /** Whose permissions the rule runs with; null means the creator. */
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "restrict" }),
    /** Why the system switched the rule off; null when a person did, or it is on. */
    disabledReason: text("disabled_reason"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("automation_rules_workspace_idx").on(t.workspaceId),
    index("automation_rules_trigger_workspace_idx").on(t.trigger, t.workspaceId).where(sql`${t.enabled} = true`),
    check(
      "automation_rules_trigger_check",
      sql`${t.trigger} IN ('ticket.created', 'ticket.status_changed', 'ticket.assigned', 'ticket.field_changed', 'ticket.linked', 'comment.added', 'due_date_approaching', 'schedule', 'manual', 'pr.opened', 'pr.ready', 'pr.merged', 'pr.closed', 'pr.checks_failed', 'pr.review_requested', 'pr.changes_requested', 'pr.approved', 'webhook.received')`,
    ),
    check("automation_rules_disabled_reason_check", sql`${t.disabledReason} IN ('actor_left', 'actor_deactivated', 'actor_no_access')`),
    check("automation_rules_conditions_array", sql`jsonb_typeof(${t.conditions}) = 'array'`),
    check("automation_rules_actions_array", sql`jsonb_typeof(${t.actions}) = 'array'`),
  ],
);

/**
 * One row per (rule, ticket, due date) firing of the daily due-date scan, so a
 * rule fires at most once per ticket per due date instead of spamming daily
 * (A11a). Changing the due date is a new row — it legitimately refires.
 */
/**
 * One row per automation execution (A11b run log): which rule ran against
 * which ticket (when there is one), whether its actions succeeded, and the
 * per-action outcome detail. `ruleName` is snapshotted so history survives
 * rule deletion (`ruleId` nulls out).
 */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id").references(() => automationRules.id, { onDelete: "set null" }),
    ruleName: text("rule_name").notNull(),
    trigger: text("trigger").notNull(),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    ticketKey: text("ticket_key"),
    status: text("status").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("automation_runs_created_idx").on(t.createdAt),
    index("automation_runs_ticket_idx").on(t.ticketId),
    index("automation_runs_workspace_created_idx").on(t.workspaceId, t.createdAt.desc()),
    index("automation_runs_rule_created_idx").on(t.ruleId, t.createdAt.desc()),
    check(
      "automation_runs_trigger_check",
      sql`${t.trigger} IN ('ticket.created', 'ticket.status_changed', 'ticket.assigned', 'ticket.field_changed', 'ticket.linked', 'comment.added', 'due_date_approaching', 'schedule', 'manual', 'pr.opened', 'pr.ready', 'pr.merged', 'pr.closed', 'pr.checks_failed', 'pr.review_requested', 'pr.changes_requested', 'pr.approved', 'webhook.received')`,
    ),
    check("automation_runs_status_check", sql`${t.status} IN ('succeeded', 'failed', 'partial')`),
    check("automation_runs_detail_object_check", sql`jsonb_typeof(${t.detail}) = 'object'`),
  ],
);

export const automationRuleFires = pgTable(
  "automation_rule_fires",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ruleId: uuid("rule_id")
      .notNull()
      .references(() => automationRules.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    firedAt: timestamp("fired_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("automation_rule_fires_rule_ticket_due_uq").on(t.ruleId, t.ticketId, t.dueDate),
    index("automation_rule_fires_ticket_idx").on(t.ticketId),
  ],
);
