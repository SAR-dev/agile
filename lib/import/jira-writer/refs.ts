import { findImportRef } from "@/lib/import/refs";
import type { ImportSource } from "@/lib/import/types";

export async function refFor(workspaceId: string, source: ImportSource, externalId: string): Promise<string | null> {
  return (await findImportRef(workspaceId, source, externalId))?.entityId ?? null;
}
