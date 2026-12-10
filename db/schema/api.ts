import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("api_tokens_workspace_idx").on(t.workspaceId)],
);
