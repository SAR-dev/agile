/** `import_refs` access: the idempotency map between source objects and target rows. */
import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import type { ImportSource } from "./types";

export type ImportRefInput = {
  workspaceId: string;
  source: ImportSource;
  externalId: string;
  entityType: string;
  entityId: string;
};

export async function findImportRef(
  workspaceId: string,
  source: ImportSource,
  externalId: string,
): Promise<{ entityType: string; entityId: string } | null> {
  const [row] = await db
    .select({ entityType: importRefs.entityType, entityId: importRefs.entityId })
    .from(importRefs)
    .where(and(eq(importRefs.workspaceId, workspaceId), eq(importRefs.source, source), eq(importRefs.externalId, externalId)))
    .limit(1);
  return row ?? null;
}

/**
 * Records a mapping. Re-importing the same source object is a no-op rather than
 * an error so a retried item cannot fail on its own earlier success.
 */
export async function recordImportRef(input: ImportRefInput): Promise<void> {
  await db.insert(importRefs).values(input).onConflictDoNothing();
}
