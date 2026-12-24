import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { chatCompletion } from "./client";
import { DRAFT_MAX_TOKENS } from "./constants";
import { getInternalSettings } from "./settings-service";
import { buildPageSummaryPrompt, buildTicketDraftPrompt, type PageSummaryInput, type TicketDraftInput } from "./tasks";

function hostOf(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

/**
 * One provider call with the workspace's configuration. Metadata-only logging:
 * never the prompt, the completion or the key.
 */
async function complete(workspaceId: string, prompt: { system: string; user: string }, maxTokens: number): Promise<{ text: string }> {
  const settings = await getInternalSettings(workspaceId);
  if (!settings?.enabled) throw new ValidationError({ key: "ai.notEnabled" });

  const started = Date.now();
  try {
    const result = await chatCompletion({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      maxTokens,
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
      "AI completion",
    );
    return { text: result.text };
  } catch (error) {
    logger.info(
      { workspaceId, model: settings.model, host: hostOf(settings.baseUrl), durationMs: Date.now() - started, outcome: "error" },
      "AI completion failed",
    );
    throw error;
  }
}

/** Drafts an ticket description. */
export async function draftTicketDescription(workspaceId: string, input: TicketDraftInput): Promise<{ text: string }> {
  const { system, user } = buildTicketDraftPrompt(input);
  return complete(workspaceId, { system, user }, DRAFT_MAX_TOKENS[input.outputLocale]);
}

/** Summarises a wiki page. */
export async function summariseWikiPage(workspaceId: string, input: PageSummaryInput): Promise<{ text: string }> {
  const { system, user } = buildPageSummaryPrompt(input);
  return complete(workspaceId, { system, user }, DRAFT_MAX_TOKENS[input.outputLocale]);
}
