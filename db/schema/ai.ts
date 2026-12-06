import { bigint, boolean, index, integer, pgTable, smallint, text, timestamp, unique, uuid, vector } from "drizzle-orm/pg-core";
import { aiFeature, embeddingSource } from "./enums";
import { users } from "./identity";
import { workspaces } from "./workspaces";

export const aiSettings = pgTable("ai_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  embeddingsEnabled: boolean("embeddings_enabled").notNull().default(false),
  disabledFeatures: aiFeature("disabled_features").array().notNull().default([]),
  monthlyTokenBudget: bigint("monthly_token_budget", { mode: "number" }),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRequests = pgTable(
  "ai_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    feature: aiFeature("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    status: text("status").notNull(),
    issueId: uuid("issue_id"),
    pageId: uuid("page_id"),
    accepted: boolean("accepted"),
    rating: smallint("rating"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_requests_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("ai_requests_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const aiSummaries = pgTable(
  "ai_summaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    kind: text("kind").notNull(),
    contentText: text("content_text").notNull(),
    sourceHash: text("source_hash").notNull(),
    model: text("model"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("ai_summaries_target_kind_uq").on(t.targetType, t.targetId, t.kind)],
);

export const embeddings = pgTable(
  "embeddings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    sourceType: embeddingSource("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    chunkIndex: smallint("chunk_index").notNull().default(0),
    contentHash: text("content_hash").notNull(),
    embedding: vector("embedding", { dimensions: 1024 }).notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("embeddings_source_chunk_uq").on(t.sourceType, t.sourceId, t.chunkIndex),
    index("embeddings_workspace_idx").on(t.workspaceId),
  ],
);

// The plan calls these ai_settings / ai_requests; these aliases match the agreed export contract.
export const aiFeatureFlags = aiSettings;
export const aiUsage = aiRequests;
