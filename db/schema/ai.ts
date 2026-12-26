import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { workspaces } from "./workspaces";

/** One OpenAI-compatible AI server per workspace; the key is write-only and encrypted. */
export const workspaceAiSettings = pgTable("workspace_ai_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  baseUrl: text("base_url").notNull(),
  model: text("model").notNull(),
  /** Null when the server needs no key (Ollama, LM Studio, …). */
  apiKeyEnc: text("api_key_enc"),
  enabled: boolean("enabled").notNull().default(false),
  /** Whether the model accepts images, so project chat may send them. */
  supportsImages: boolean("supports_images").notNull().default(false),
  /** Whether people may attach PDFs in project chat. */
  allowPdfUploads: boolean("allow_pdf_uploads").notNull().default(false),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
