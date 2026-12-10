import { db } from "@/db/index";
import { workspaceAiSettings } from "@/db/schema/ai";
import { encryptAiKey } from "@/lib/ai/secret";

/** Creates a workspace AI configuration through the real encryption helper. */
export async function createAiSettings(input: {
  workspaceId: string;
  userId: string;
  baseUrl?: string;
  model?: string;
  apiKey?: string | null;
  enabled?: boolean;
}) {
  const [row] = await db
    .insert(workspaceAiSettings)
    .values({
      workspaceId: input.workspaceId,
      baseUrl: input.baseUrl ?? "https://api.example.test/v1",
      model: input.model ?? "test-model",
      apiKeyEnc: input.apiKey ? encryptAiKey(input.apiKey, input.workspaceId) : null,
      enabled: input.enabled ?? true,
      createdBy: input.userId,
      updatedBy: input.userId,
    })
    .returning();
  if (!row) throw new Error("Could not create AI settings");
  return row;
}
