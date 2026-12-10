import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { chatCompletion } from "./client";
import { DRAFT_MAX_TOKENS } from "./constants";
import { getInternalSettings } from "./settings-service";
import { buildIssueDraftPrompt, type IssueDraftInput } from "./tasks";

function hostOf(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

/**
 * Drafts an issue description with the workspace's AI server. Metadata-only
 * logging: never the prompt, the completion or the key.
 */
export async function draftIssueDescription(
  workspaceId: string,
  input: Omit<IssueDraftInput, "outputLocale"> & { outputLocale: IssueDraftInput["outputLocale"] },
) {
  const settings = await getInternalSettings(workspaceId);
  if (!settings?.enabled) throw new ValidationError({ key: "ai.notEnabled" });

  const { system, user } = buildIssueDraftPrompt(input);
  const started = Date.now();
  try {
    const result = await chatCompletion({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      maxTokens: DRAFT_MAX_TOKENS[input.outputLocale],
    });
    logger.info(
      {
        workspaceId,
        model: settings.model,
        host: hostOf(settings.baseUrl),
        status: result.status,
        durationMs: Date.now() - started,
        outcome: "ok",
      },
      "AI draft generated",
    );
    return { text: result.text };
  } catch (error) {
    logger.info(
      {
        workspaceId,
        model: settings.model,
        host: hostOf(settings.baseUrl),
        durationMs: Date.now() - started,
        outcome: "error",
      },
      "AI draft failed",
    );
    throw error;
  }
}
